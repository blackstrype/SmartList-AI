import { useState, useEffect, useRef, useCallback } from 'react';
import { db, auth } from './firebase';
import { collection, doc, addDoc, updateDoc, deleteDoc, onSnapshot, writeBatch, query, where } from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import Login from './components/Login';
import SandboxHeader from './components/SandboxHeader';
import NotificationCenter from './components/NotificationCenter';
import Navbar from './components/Navbar';
import WelcomeBanner from './components/WelcomeBanner';
import ActiveListTab from './components/ActiveListTab';
import VoiceSandboxTab from './components/VoiceSandboxTab';
import AnalyticsTab from './components/AnalyticsTab';
import Footer from './components/Footer';
import { getCurrentAppTime, setGlobalTimeShift, getGlobalTimeShift } from './utils/timeProvider';
import { snapInterval, parseVoiceCommandFallback } from './utils/voice';
import { lookupCategory, saveToCategoryMap } from './utils/categoryCache';
import { interpretVoiceCommand, categorizeItem } from './services/ai';

// Brave exposes the Web Speech API but disables the speech service behind it,
// so recognition fails immediately with a "network" error.
const isBraveBrowser = () => typeof navigator !== 'undefined' && !!navigator.brave;
const BRAVE_VOICE_MESSAGE = "Brave doesn't support voice input. Use Chrome or Safari to speak, or type the command below.";

// Pre-configured typical items for the simulation
const INITIAL_ITEMS = [
  { id: '1', name: 'Organic Milk 2%', checked: false, category: 'Dairy & Eggs', location: 'Supermarché', frequencyCount: 14, intervalDays: 7, lastAdded: getCurrentAppTime() - (6 * 24 * 60 * 60 * 1000), autoAdded: false },
  { id: '2', name: 'Whole Wheat Bread', checked: false, category: 'Bakery', location: 'Boulangerie', frequencyCount: 12, intervalDays: 7, lastAdded: getCurrentAppTime() - (4 * 24 * 60 * 60 * 1000), autoAdded: false },
  { id: '3', name: 'Fresh Bananas', checked: false, category: 'Produce', location: 'Primeur', frequencyCount: 18, intervalDays: 0, lastAdded: getCurrentAppTime() - (3 * 24 * 60 * 60 * 1000), autoAdded: false },
  { id: '4', name: 'Greek Yogurt (Vanilla)', checked: true, category: 'Dairy & Eggs', location: 'Supermarché', frequencyCount: 8, intervalDays: 7, lastAdded: getCurrentAppTime() - (2 * 24 * 60 * 60 * 1000), autoAdded: false },
  { id: '5', name: 'Avocados', checked: false, category: 'Produce', location: 'Primeur', frequencyCount: 9, intervalDays: 0, lastAdded: getCurrentAppTime(), autoAdded: false },
  { id: '6', name: 'Paper Towels', checked: true, category: 'Household', location: 'Supermarché', frequencyCount: 5, intervalDays: 30, lastAdded: getCurrentAppTime() - (15 * 24 * 60 * 60 * 1000), autoAdded: false }
];


export default function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [items, setItems] = useState([]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (!currentUser) setItems([]);
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);
  const [newItemName, setNewItemName] = useState('');
  const [newItemRecurrence, setNewItemRecurrence] = useState(0); // 0 = no recurrence
  const [activeTab, setActiveTab] = useState('list'); // 'list' | 'analytics' | 'voice' | 'settings'
  const [sortMethod, setSortMethod] = useState('none'); // 'none' | 'location' | 'alphabetical'
  const [isVoiceActive, setIsVoiceActive] = useState(false);
  const [voiceResultText, setVoiceResultText] = useState('');
  const [voiceStatus, setVoiceStatus] = useState(() => {
    if (isBraveBrowser()) return BRAVE_VOICE_MESSAGE;
    return (window.SpeechRecognition || window.webkitSpeechRecognition)
      ? 'Click mic to speak to Gemini...'
      : 'Voice input is not supported in this browser. Type the command below instead.';
  });
  const [voiceLang, setVoiceLang] = useState('en-US'); // 'en-US' | 'fr-FR'
  const [uiTimeShift, setUiTimeShift] = useState(0); // Simulated time engine days elapsed (UI only)
  const [notifications, setNotifications] = useState([]);
  const [isSortingAI, setIsSortingAI] = useState(false);
  const [geminiStatus, setGeminiStatus] = useState('');
  const [isGeminiParsing, setIsGeminiParsing] = useState(false);
  
  const [editingItem, setEditingItem] = useState(null);
  const [showWelcome, setShowWelcome] = useState(() => {
    const saved = localStorage.getItem('smartlist_show_welcome');
    return saved !== null ? JSON.parse(saved) : true;
  });

  // Sync with Firestore and seed INITIAL_ITEMS if empty
  useEffect(() => {
    if (!user) return;
    const colRef = collection(db, "items");
    const q = query(colRef, where("userId", "==", user.uid));

    const unsubscribe = onSnapshot(q, async (snapshot) => {
      if (snapshot.empty) {
        const batch = writeBatch(db);
        INITIAL_ITEMS.forEach((item) => {
          const { id, ...itemData } = item;
          // Add a createdAt timestamp for chronological ordering
          itemData.createdAt = getCurrentAppTime() - (6 - parseInt(id)) * 1000;
          itemData.userId = user.uid;
          const docRef = doc(collection(db, "items")); // Auto ID to prevent conflicts across users
          batch.set(docRef, itemData);
        });
        try {
          await batch.commit();
        } catch (err) {
          console.error("Error seeding Firestore database: ", err);
        }
      } else {
        const itemsList = [];
        snapshot.forEach((doc) => {
          const data = doc.data();
          itemsList.push({ 
            id: doc.id, 
            ...data,
            location: data.location !== undefined ? data.location : (data.aisle || 'Supermarché'),
            intervalDays: snapInterval(data.intervalDays)
          });
        });
        // Sort items by createdAt descending (newest on top) to match "As Added" order
        itemsList.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        setItems(itemsList);
      }
    });

    return () => unsubscribe();
  }, [user]);

  const handleDismissWelcome = () => {
    setShowWelcome(false);
    localStorage.setItem('smartlist_show_welcome', 'false');
  };



  const dismissNotification = useCallback((id) => {
    setNotifications(prev => {
      const exists = prev.find(n => n.id === id);
      if (!exists || exists.exiting) return prev;
      return prev.map(n => n.id === id ? { ...n, exiting: true } : n);
    });
    setTimeout(() => {
      setNotifications(prev => prev.filter(n => n.id !== id));
    }, 300);
  }, []);

  const addNotification = useCallback((msg) => {
    const id = `${getCurrentAppTime()}-${Math.random().toString(36).slice(2, 11)}`;
    setNotifications(prev => [...prev, { id, msg, exiting: false }]);
    setTimeout(() => {
      dismissNotification(id);
    }, 6000);
  }, [dismissNotification]);

  const addItemDirectly = async (name, days, isVoice = false, resolvedCategory = null, resolvedLocation = null) => {
    // Determine category and location based on simple name-matching database lookup if not pre-resolved
    let category = resolvedCategory;
    let location = resolvedLocation;

    if (!resolvedCategory || !resolvedLocation) {
      const lowerName = name.toLowerCase();
      // 1. Local cache (built-in map + anything Gemini categorised before)
      let resolved = lookupCategory(name);

      // 2. Ask Gemini (through the Cloud Function) for unknown items, then cache it
      if (!resolved) {
        try {
          const aiResult = await categorizeItem(name);
          if (aiResult?.category && aiResult?.location) {
            resolved = { category: aiResult.category, location: aiResult.location };
            saveToCategoryMap(lowerName, resolved);
          }
        } catch (err) {
          console.warn("AI Categorization failed, defaulting.", err);
        }
      }

      if (!category) category = resolved?.category || 'Other';
      if (!location) location = resolved?.location || 'Supermarché';
    }

    const newItem = {
      name,
      checked: false,
      category,
      location,
      frequencyCount: isVoice ? 2 : 1,
      intervalDays: snapInterval(days),
      lastAdded: getCurrentAppTime(),
      autoAdded: isVoice,
      createdAt: getCurrentAppTime(),
      userId: user.uid
    };

    try {
      await addDoc(collection(db, "items"), newItem);
    } catch (err) {
      console.error("Error adding document to Firestore: ", err);
      addNotification("Error adding item to database.");
    }
  };

  const handleAddSubmit = (e) => {
    e.preventDefault();
    if (!newItemName.trim()) return;
    addItemDirectly(newItemName.trim(), newItemRecurrence);
    addNotification(`Added: ${newItemName.trim()}`);
    setNewItemName('');
    setNewItemRecurrence(0);
  };

  // Local regex-based command parser, used only when the Gemini function is unreachable
  const processVoiceCommandFallback = async (text) => {
    const parsed = parseVoiceCommandFallback(text);
    if (!parsed) {
      setVoiceStatus("Couldn't recognize that command.");
      return;
    }
    const { name, intervalDays } = parsed;
    await addItemDirectly(name, intervalDays, true);
    setVoiceStatus(`Offline parse: "${name}" ${intervalDays > 0 ? `every ${intervalDays} days` : '(one-time)'}`);
    addNotification(`Added (offline parser): ${name} ${intervalDays > 0 ? `(every ${intervalDays}d)` : ''}`);
  };

  // Sends the transcript to Gemini through the interpretVoiceCommand Cloud Function
  // and applies the structured result to the list.
  const processVoiceCommand = async (text) => {
    setIsGeminiParsing(true);
    setVoiceStatus(`Gemini is interpreting: "${text}"...`);

    let parsedItems;
    try {
      parsedItems = await interpretVoiceCommand(text, voiceLang);
    } catch (err) {
      console.warn("Gemini voice interpretation failed. Using the offline parser:", err);
      await processVoiceCommandFallback(text);
      setIsGeminiParsing(false);
      return;
    }

    try {
      if (parsedItems.length === 0) {
        setVoiceStatus(`Gemini didn't find any grocery items in "${text}". Try "add milk every 7 days".`);
        return;
      }

      await Promise.all(parsedItems.map((item) => {
        // Gemini's categorisation feeds the same cache the manual add form uses
        saveToCategoryMap(item.name.toLowerCase(), { category: item.category, location: item.location });
        return addItemDirectly(item.name, snapInterval(item.intervalDays), true, item.category, item.location);
      }));

      const summary = parsedItems
        .map((i) => (i.intervalDays > 0 ? `${i.name} (every ${i.intervalDays}d)` : i.name))
        .join(", ");
      setVoiceStatus(`Gemini added: ${summary}`);
      addNotification(`Added via Gemini Voice: ${summary}`);
    } finally {
      setIsGeminiParsing(false);
    }
  };

  // Voice recognition setup
  const recognitionRef = useRef(null);
  const voiceLangRef = useRef(voiceLang);
  const processVoiceCommandRef = useRef(null);

  // Keep refs synchronized
  useEffect(() => {
    voiceLangRef.current = voiceLang;
  }, [voiceLang]);

  useEffect(() => {
    processVoiceCommandRef.current = processVoiceCommand;
  });

  useEffect(() => {
    // Initialize Web Speech API if supported
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition && !isBraveBrowser()) {
      const rec = new SpeechRecognition();
      rec.continuous = false;
      rec.interimResults = false;
      rec.lang = voiceLangRef.current;

      rec.onstart = () => {
        setIsVoiceActive(true);
        setVoiceStatus('Listening for "Add [Item] every [N] days"...');
      };

      rec.onresult = (event) => {
        const transcript = event.results[0][0].transcript;
        setVoiceResultText(transcript);
        processVoiceCommandRef.current(transcript);
      };

      rec.onerror = (event) => {
        console.error("Speech Recognition Error:", event);
        const errType = event.error || "security-block";
        let friendlyMsg;
        
        if (errType === 'not-allowed') {
          friendlyMsg = "Microphone permission denied. Allow microphone access for this site in your browser settings, or type the command below.";
        } else if (errType === 'no-speech') {
          friendlyMsg = "No speech was detected. Click the microphone to try again.";
        } else if (errType === 'audio-capture') {
          friendlyMsg = "Microphone hardware capture failed. Check your connection or busy state.";
        } else if (errType === 'network') {
          friendlyMsg = isBraveBrowser()
            ? BRAVE_VOICE_MESSAGE
            : "Speech recognition needs a network connection in Chrome and Safari. Check your connection, or type the command below.";
        } else {
          friendlyMsg = `Microphone error (${errType}). You can type the command below instead.`;
        }
        
        setVoiceStatus(friendlyMsg);
        setIsVoiceActive(false);
      };

      rec.onend = () => {
        setIsVoiceActive(false);
      };

      recognitionRef.current = rec;
    }
  }, []);

  // Sync voiceLang selection to SpeechRecognition instance dynamically
  useEffect(() => {
    if (recognitionRef.current) {
      recognitionRef.current.lang = voiceLang;
      // Also update instructions status text
      const friendlyName = voiceLang === 'en-US' ? 'English' : 'French';
      setVoiceStatus(`Language switched to ${friendlyName}. Click mic to speak to Gemini...`);
    }
  }, [voiceLang]);

  // Simulates passage of time to trigger automatic recurrence updates
  const handleTimeTravel = async (days) => {
    const current = getGlobalTimeShift();
    setGlobalTimeShift(current + days);
    setUiTimeShift(getGlobalTimeShift());

    const batch = writeBatch(db);
    let updatedCount = 0;

    items.forEach(item => {
      if (item.intervalDays > 0) {
        const msSinceLast = getCurrentAppTime() - item.lastAdded;
        const daysSinceLast = msSinceLast / (24 * 60 * 60 * 1000);

        if (daysSinceLast >= item.intervalDays && item.checked) {
          updatedCount++;
          const docRef = doc(db, "items", item.id);
          batch.update(docRef, {
            checked: false, // Automatically put back in action
            lastAdded: getCurrentAppTime(), // Reset clock
            autoAdded: true, // Tag it visually
            frequencyCount: item.frequencyCount + 1
          });
        }
      }
    });

    if (updatedCount > 0) {
      try {
        await batch.commit();
        addNotification(`Temporal Engine: ${updatedCount} recurring item(s) automatically re-added to your grocery list!`);
      } catch (err) {
        console.error("Error committing batch update: ", err);
        addNotification("Error updating recurring items.");
      }
    } else {
      addNotification(`Temporal Engine: Advanced ${days} days. No recurring items reached their threshold.`);
    }
  };

  const toggleVoice = () => {
    if (isVoiceActive) {
      try {
        recognitionRef.current?.stop();
      } catch {
        setIsVoiceActive(false);
      }
    } else {
      setVoiceResultText('');
      setVoiceStatus('Warming up Microphone...');
      if (!recognitionRef.current) {
        setVoiceStatus(isBraveBrowser()
          ? BRAVE_VOICE_MESSAGE
          : 'Voice input could not start in this browser. Type the command below instead.');
        return;
      }
      try {
        recognitionRef.current.start();
      } catch (e) {
        console.error("Failed to start voice recognition capture loop:", e);
        setVoiceStatus('Microphone start failed. Check microphone permissions, or type the command below.');
        setIsVoiceActive(false);
      }
    }
  };

  const handleTypedVoiceCommand = (text) => {
    if (!text || !text.trim()) return;
    setVoiceResultText(text);
    processVoiceCommand(text);
  };

  const toggleItem = async (id) => {
    const item = items.find(i => i.id === id);
    if (!item) return;

    const isChecking = !item.checked;
    const docRef = doc(db, "items", id);
    try {
      await updateDoc(docRef, {
        checked: isChecking,
        frequencyCount: isChecking ? item.frequencyCount + 1 : item.frequencyCount,
        lastAdded: isChecking ? getCurrentAppTime() : item.lastAdded,
        autoAdded: isChecking ? false : item.autoAdded
      });
    } catch (err) {
      console.error("Error updating document in Firestore: ", err);
      addNotification("Error updating item status.");
    }
  };

  const deleteItem = async (id) => {
    const docRef = doc(db, "items", id);
    try {
      await deleteDoc(docRef);
    } catch (err) {
      console.error("Error deleting document from Firestore: ", err);
      addNotification("Error deleting item.");
    }
  };

  const saveEditedItem = async (e) => {
    e.preventDefault();
    if (!editingItem.name.trim()) return;
    
    const docRef = doc(db, "items", editingItem.id);
    try {
      await updateDoc(docRef, {
        name: editingItem.name.trim(),
        category: editingItem.category,
        location: editingItem.location,
        intervalDays: editingItem.intervalDays
      });
      addNotification(`Saved: ${editingItem.name}`);
      setEditingItem(null);
    } catch (err) {
      console.error("Error updating document in Firestore: ", err);
      addNotification("Error saving item edits.");
    }
  };

  // Simulates Gemini Cognitive Location Sorting Process
  const triggerAILocationSort = () => {
    setIsSortingAI(true);
    setGeminiStatus('Gemini is mapping shopping locations to your list items...');

    setTimeout(() => {
      setGeminiStatus('Rearranging items dynamically for optimal walking path...');
      setTimeout(() => {
        setSortMethod('location');
        setIsSortingAI(false);
        setGeminiStatus('');
        addNotification('Gemini optimized your grocery list by location layout!');
      }, 1000);
    }, 1200);
  };

  // Sort logic mapping
  const getSortedItems = () => {
    const { activeItems, checkedItems } = items.reduce(
      (acc, item) => {
        if (item.checked) acc.checkedItems.push(item);
        else acc.activeItems.push(item);
        return acc;
      },
      { activeItems: [], checkedItems: [] }
    );

    const sortFn = (a, b) => {
      if (sortMethod === 'alphabetical') {
        return a.name.localeCompare(b.name);
      } else if (sortMethod === 'location') {
        // Physical layout ordering simulation by store/location: Greengrocer -> Bakery -> Butcher -> Dry Goods -> Supermarket
        const locationOrder = {
          'Primeur': 1,
          'Boulangerie': 2,
          'Boucherie': 3,
          'Épicerie': 4,
          'Supermarché': 5
        };
        const orderA = locationOrder[a.location] || 100;
        const orderB = locationOrder[b.location] || 100;
        return orderA - orderB;
      }
      return 0; // Default: Insertion order (reverse ID)
    };

    return {
      active: sortMethod === 'none' ? activeItems : [...activeItems].sort(sortFn),
      checked: checkedItems
    };
  };

  const sortedLists = getSortedItems();

  if (authLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600"></div>
      </div>
    );
  }

  if (!user) {
    return <Login />;
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col font-sans">
      <SandboxHeader 
        uiTimeShift={uiTimeShift}
        handleTimeTravel={handleTimeTravel} 
        setUiTimeShift={setUiTimeShift}
        user={user}
      />

      <NotificationCenter 
        notifications={notifications} 
        dismissNotification={dismissNotification} 
      />

      <Navbar 
        activeTab={activeTab} 
        setActiveTab={setActiveTab}
        user={user} 
      />

      <main className="flex-1 max-w-5xl w-full mx-auto p-4 md:p-6 grid grid-cols-1 gap-6">
        <WelcomeBanner 
          showWelcome={showWelcome} 
          handleDismissWelcome={handleDismissWelcome} 
        />

        {activeTab === 'list' && (
          <ActiveListTab
            items={items}
            newItemName={newItemName}
            setNewItemName={setNewItemName}
            newItemRecurrence={newItemRecurrence}
            setNewItemRecurrence={setNewItemRecurrence}
            handleAddSubmit={handleAddSubmit}
            setActiveTab={setActiveTab}
            sortMethod={sortMethod}
            setSortMethod={setSortMethod}
            triggerAILocationSort={triggerAILocationSort}
            isSortingAI={isSortingAI}
            geminiStatus={geminiStatus}
            editingItem={editingItem}
            setEditingItem={setEditingItem}
            saveEditedItem={saveEditedItem}
            toggleItem={toggleItem}
            deleteItem={deleteItem}
            sortedLists={sortedLists}
          />
        )}

        {activeTab === 'voice' && (
          <VoiceSandboxTab
            voiceLang={voiceLang}
            setVoiceLang={setVoiceLang}
            isGeminiParsing={isGeminiParsing}
            isVoiceActive={isVoiceActive}
            toggleVoice={toggleVoice}
            voiceStatus={voiceStatus}
            voiceResultText={voiceResultText}
            handleTypedVoiceCommand={handleTypedVoiceCommand}
          />
        )}

        {activeTab === 'analytics' && (
          <AnalyticsTab
            items={items}
            addItemDirectly={addItemDirectly}
            addNotification={addNotification}
          />
        )}
      </main>

      <Footer />
    </div>
  );
}
