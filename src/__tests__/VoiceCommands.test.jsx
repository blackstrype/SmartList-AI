import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import App from '../App';
import * as firestore from 'firebase/firestore';
import { interpretVoiceCommand, categorizeItem } from '../services/ai';

vi.mock('../firebase', () => ({ db: {}, auth: {}, functions: {} }));

vi.mock('../services/ai', () => ({
  interpretVoiceCommand: vi.fn(),
  categorizeItem: vi.fn(),
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  doc: vi.fn(),
  addDoc: vi.fn(),
  updateDoc: vi.fn(),
  deleteDoc: vi.fn(),
  onSnapshot: vi.fn(),
  writeBatch: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
}));

vi.mock('firebase/auth', () => ({
  onAuthStateChanged: vi.fn((auth, cb) => {
    cb({ uid: 'test-user-id' });
    return vi.fn();
  }),
}));

const sendTypedCommand = (text) => {
  fireEvent.click(screen.getByRole('button', { name: /Gemini Voice/i }));
  const input = screen.getByPlaceholderText(/Add paper towels every 5 days/i);
  fireEvent.change(input, { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: /^Send$/ }));
};

describe('Gemini voice commands', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    firestore.onSnapshot.mockImplementation((q, callback) => {
      callback({ empty: false, forEach: () => {} });
      return vi.fn();
    });
    firestore.addDoc.mockResolvedValue({ id: 'new' });
  });

  it('sends the transcript to the function and applies the structured result', async () => {
    interpretVoiceCommand.mockResolvedValueOnce([
      { name: 'Whole Wheat Bread', category: 'Bakery', location: 'Boulangerie', intervalDays: 7 },
    ]);

    render(<App />);
    sendTypedCommand('add whole wheat bread every 7 days');

    await waitFor(() => expect(firestore.addDoc).toHaveBeenCalledTimes(1));
    expect(interpretVoiceCommand).toHaveBeenCalledWith('add whole wheat bread every 7 days', 'en-US');

    const saved = firestore.addDoc.mock.calls[0][1];
    expect(saved).toMatchObject({
      name: 'Whole Wheat Bread',
      category: 'Bakery',
      location: 'Boulangerie',
      intervalDays: 7,
      checked: false,
      autoAdded: true,
      userId: 'test-user-id',
    });
    // Gemini already categorised it, so no second AI call is made
    expect(categorizeItem).not.toHaveBeenCalled();
    expect(await screen.findByText(/Gemini added: Whole Wheat Bread \(every 7d\)/)).toBeInTheDocument();
  });

  it('adds every item from a multi-item command and passes the chosen language', async () => {
    interpretVoiceCommand.mockResolvedValueOnce([
      { name: 'Œufs', category: 'Dairy & Eggs', location: 'Primeur', intervalDays: 0 },
      { name: 'Baguette', category: 'Bakery', location: 'Boulangerie', intervalDays: 3 },
    ]);

    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Gemini Voice/i }));
    fireEvent.click(screen.getByRole('button', { name: /FR/ }));
    sendTypedCommand('ajoute des oeufs et une baguette tous les jours');

    await waitFor(() => expect(firestore.addDoc).toHaveBeenCalledTimes(2));
    expect(interpretVoiceCommand).toHaveBeenCalledWith('ajoute des oeufs et une baguette tous les jours', 'fr-FR');
    const names = firestore.addDoc.mock.calls.map((c) => c[1].name).sort();
    expect(names).toEqual(['Baguette', 'Œufs']);
  });

  it('caches Gemini categories so a later manual add skips the AI call', async () => {
    interpretVoiceCommand.mockResolvedValueOnce([
      { name: 'Kombucha', category: 'Pantry', location: 'Épicerie', intervalDays: 14 },
    ]);

    render(<App />);
    sendTypedCommand('add kombucha every two weeks');
    await waitFor(() => expect(firestore.addDoc).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole('button', { name: /Active List/i }));
    fireEvent.change(screen.getByPlaceholderText(/e.g. Almond Milk/i), { target: { value: 'Kombucha' } });
    fireEvent.click(screen.getByRole('button', { name: /Add to Shopping List/i }));

    await waitFor(() => expect(firestore.addDoc).toHaveBeenCalledTimes(2));
    expect(categorizeItem).not.toHaveBeenCalled();
    expect(firestore.addDoc.mock.calls[1][1]).toMatchObject({ category: 'Pantry', location: 'Épicerie' });
  });

  it('falls back to the offline parser when the function fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    interpretVoiceCommand.mockRejectedValueOnce(Object.assign(new Error('unavailable'), { code: 'functions/unavailable' }));
    categorizeItem.mockRejectedValue(new Error('unavailable'));

    render(<App />);
    sendTypedCommand('add organic milk every 7 days');

    await waitFor(() => expect(firestore.addDoc).toHaveBeenCalledTimes(1));
    expect(firestore.addDoc.mock.calls[0][1]).toMatchObject({
      name: 'Organic milk',
      intervalDays: 7,
      category: 'Dairy & Eggs', // from the local cache, no AI needed
    });
    expect(await screen.findByText(/Offline parse/)).toBeInTheDocument();
  });

  it('adds nothing when Gemini finds no grocery items', async () => {
    interpretVoiceCommand.mockResolvedValueOnce([]);

    render(<App />);
    sendTypedCommand('what is the weather like');

    expect(await screen.findByText(/didn't find any grocery items/)).toBeInTheDocument();
    expect(firestore.addDoc).not.toHaveBeenCalled();
  });

  it('tells Brave users that voice input is unavailable', () => {
    // Brave ships a SpeechRecognition that always fails, so it must not be used
    const start = vi.fn();
    window.webkitSpeechRecognition = vi.fn(function () { this.start = start; });
    Object.defineProperty(navigator, 'brave', { value: { isBrave: () => Promise.resolve(true) }, configurable: true });
    try {
      render(<App />);
      fireEvent.click(screen.getByRole('button', { name: /Gemini Voice/i }));
      expect(screen.getByText(/Brave doesn't support voice input/)).toBeInTheDocument();

      // Clicking the mic keeps the explanation instead of starting a doomed recording
      const mic = screen.getByText('Microphone Ready').closest('div').previousElementSibling;
      fireEvent.click(mic);
      expect(start).not.toHaveBeenCalled();
      expect(screen.getByText(/Brave doesn't support voice input/)).toBeInTheDocument();
    } finally {
      delete navigator.brave;
      delete window.webkitSpeechRecognition;
    }
  });
});
