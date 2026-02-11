"use client";

import React, { useState, useEffect, useRef } from 'react';
// 💰 NAYA: Share2, TrendingDown, IndianRupee icons add kiye hain
import { Refrigerator, ShoppingCart, Camera, Plus, AlertTriangle, CheckCircle2, Clock, X, UploadCloud, Trash2, Loader2, Info, Mic, ChefHat, Share2, TrendingDown, IndianRupee } from 'lucide-react';
import { collection, addDoc, onSnapshot, query, orderBy, deleteDoc, doc } from 'firebase/firestore';
import { db } from '../src/lib/firebase';
import { analyzeImage, analyzeVoiceText, generateRecipe } from '../src/lib/gemini'; 

export default function SmartFridgeDashboard() {
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isScanModalOpen, setIsScanModalOpen] = useState(false);
  const [isScanning, setIsScanning] = useState(false); 
  const [isListening, setIsListening] = useState(false); 
  const [liveTranscript, setLiveTranscript] = useState(""); 
  const fileInputRef = useRef<HTMLInputElement>(null); 
  
  const [alertConfig, setAlertConfig] = useState<{show: boolean, message: string, type: 'success' | 'error' | 'warning' | 'info'}>({ show: false, message: '', type: 'success' });
  const [inventory, setInventory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [shoppingList, setShoppingList] = useState<string[] | null>(null); 
  const [isGeneratingList, setIsGeneratingList] = useState(false);

  // 👨‍👩‍👧‍👦 NAYA: Family Sharing Fridge ID State
  const [fridgeId, setFridgeId] = useState<string>('my-fridge');

  const [recipeData, setRecipeData] = useState<any>(null);
  const [isRecipeModalOpen, setIsRecipeModalOpen] = useState(false);
  const [isGeneratingRecipe, setIsGeneratingRecipe] = useState(false);

  // 💰 NAYA: newItem mein 'price' add kiya
  const [newItem, setNewItem] = useState({
    name: '', qty: '', unit: 'kg', category: 'Vegetables', expiryDate: '', price: ''
  });

  const showAlert = (message: string, type: 'success' | 'error' | 'warning' | 'info' = 'success') => {
    setAlertConfig({ show: true, message, type });
  };

  const speakLikeJarvis = (text: string) => {
    if ('speechSynthesis' in window) {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 0.9;
      utterance.pitch = 1;
      
      const voices = window.speechSynthesis.getVoices();
      const hindiVoice = voices.find(v => v.lang.includes('hi-IN') || v.name.includes('Hindi'));
      if (hindiVoice) utterance.voice = hindiVoice;

      window.speechSynthesis.speak(utterance);
    }
  };

  // 🔗 NAYA: SHARE FRIDGE LINK FUNCTION
  const handleShareFridge = () => {
    const link = window.location.href;
    navigator.clipboard.writeText(link);
    showAlert("🔗 Invite link copied! WhatsApp your family so they can join your fridge.", "success");
  };

  useEffect(() => {
    // 👨‍👩‍👧‍👦 NAYA: URL se Fridge ID nikalna ya naya banana
    const urlParams = new URLSearchParams(window.location.search);
    let currentFridgeId = urlParams.get('fridge');
    
    if (!currentFridgeId) {
      currentFridgeId = 'FRIDGE-' + Math.random().toString(36).substring(2, 8).toUpperCase();
      window.history.pushState({}, '', `?fridge=${currentFridgeId}`);
    }
    setFridgeId(currentFridgeId);

    // 🔗 Data ab specific fridge ID se fetch hoga
    const q = query(collection(db, `fridges/${currentFridgeId}/items`), orderBy('expiryDate', 'asc'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const itemsArr = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      setInventory(itemsArr);
      setLoading(false);
    });

    if ('speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
    }
    return () => unsubscribe();
  }, []);

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItem.name || !newItem.qty || !newItem.expiryDate) return showAlert("Please fill all fields!", "warning");

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const expDate = new Date(newItem.expiryDate);
    expDate.setHours(0, 0, 0, 0);
    
    const diffTime = expDate.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

    let status = 'fresh';
    if (diffDays < 0) status = 'expired';
    else if (diffDays <= 2) status = 'danger';
    else if (diffDays <= 5) status = 'warning';

    const itemDataToSave = {
      ...newItem,
      qty: Number(newItem.qty) || 1,
      price: Number(newItem.price) || 0, // 💰 Price save ho rahi hai
      daysLeft: diffDays,
      status: status,
      createdAt: new Date()
    };

    setIsAddModalOpen(false);
    setNewItem({ name: '', qty: '', unit: 'kg', category: 'Vegetables', expiryDate: '', price: '' });

    try {
      // 🔗 Naya Path
      await addDoc(collection(db, `fridges/${fridgeId}/items`), itemDataToSave);
      showAlert(`✅ ${itemDataToSave.name} successfully added!`, "success");
    } catch (error) {
      console.error("Firebase error: ", error);
      showAlert("Background save failed! Please check Firebase.", "error");
    }
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsScanning(true);

    const reader = new FileReader();
    reader.onloadend = async () => {
      const img = new window.Image();
      img.src = reader.result as string;
      img.onload = async () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 800; 
        let width = img.width;
        let height = img.height;

        if (width > MAX_WIDTH) {
          height = Math.round((height * MAX_WIDTH) / width);
          width = MAX_WIDTH;
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);

        const compressedBase64 = canvas.toDataURL('image/jpeg', 0.8);

        try {
          const aiResult = await analyzeImage(compressedBase64);
          if (aiResult && aiResult.items && Array.isArray(aiResult.items) && aiResult.items.length > 0) {
            setIsScanModalOpen(false);
            setIsScanning(false);
            showAlert(`✅ AI MAGIC! Gemini found ${aiResult.items.length} items. Saving to your Fridge...`, "success");

            const savePromises = aiResult.items.map(async (item: any, index: number) => {
              try {
                const safeName = item.name ? String(item.name) : `Detected Item ${index + 1}`;
                const safeCategory = item.category ? String(item.category) : 'Pantry';
                const safeQty = Number(item.qty) || 1; 
                const safeUnit = item.unit ? String(item.unit) : 'pcs';
                const safePrice = Number(item.price) || 0; // 💰 Price extraction
                const safeStorageTip = item.storageTip ? String(item.storageTip) : 'Store properly to maintain freshness.';
                const safeHealthFact = item.healthFact ? String(item.healthFact) : '';

                const today = new Date();
                let expDate = new Date(item.expiryDate);
                
                if (isNaN(expDate.getTime())) {
                  expDate = new Date();
                  expDate.setDate(today.getDate() + 5); 
                }

                const diffDays = Math.ceil((expDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
                let status = 'fresh';
                if (diffDays < 0) status = 'expired';
                else if (diffDays <= 2) status = 'danger';
                else if (diffDays <= 5) status = 'warning';

                const finalData = {
                  name: safeName, category: safeCategory, qty: safeQty, unit: safeUnit, price: safePrice,
                  expiryDate: expDate.toISOString().split('T')[0],
                  daysLeft: diffDays || 0, status: status, storageTip: safeStorageTip, healthFact: safeHealthFact,
                  createdAt: new Date()
                };

                // 🔗 Naya Path
                await addDoc(collection(db, `fridges/${fridgeId}/items`), finalData);
              } catch (fbErr) {
                console.error(`❌ Firebase save failed for item:`, item, fbErr);
              }
            });

            await Promise.all(savePromises);
          } else {
            showAlert("⚠️ AI couldn't clearly detect food items in this image. Try another one.", "warning");
            setIsScanning(false);
          }
        } catch (error) {
          console.error("Scanning Error:", error);
          showAlert("❌ Error analyzing image. Check console for details.", "error");
          setIsScanning(false);
        } finally {
          if (fileInputRef.current) fileInputRef.current.value = '';
        }
      };
    };
    reader.readAsDataURL(file);
  };

  const startVoiceRecognition = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      showAlert("Voice recognition is not supported in this browser. Please use Chrome.", "warning");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'hi-IN'; 
    recognition.interimResults = true;

    recognition.onstart = () => {
      setIsListening(true);
      setLiveTranscript(""); 
    };

    recognition.onresult = async (event: any) => {
      let currentTranscript = "";
      let isFinal = false;

      for (let i = event.resultIndex; i < event.results.length; ++i) {
        currentTranscript += event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          isFinal = true;
        }
      }
      
      setLiveTranscript(currentTranscript);

      if (isFinal) {
        setIsListening(false);
        try {
          setLiveTranscript("🧠 Jarvis is processing...");
          const aiResult = await analyzeVoiceText(currentTranscript);
          
          if (aiResult) {
            if (aiResult.items && Array.isArray(aiResult.items) && aiResult.items.length > 0) {
              if (aiResult.spokenResponse) {
                speakLikeJarvis(aiResult.spokenResponse);
                showAlert(`🤖 JARVIS: "${aiResult.spokenResponse}"`, "success");
              } else {
                showAlert(`✅ AI MAGIC! Gemini added ${aiResult.items.length} items.`, "success");
              }

              const savePromises = aiResult.items.map(async (item: any, index: number) => {
                try {
                  const safeName = item.name ? String(item.name) : `Detected Item ${index + 1}`;
                  const safeCategory = item.category ? String(item.category) : 'Pantry';
                  const safeQty = Number(item.qty) || 1; 
                  const safeUnit = item.unit ? String(item.unit) : 'pcs';
                  const safePrice = Number(item.price) || 0; // 💰 Price Extraction

                  const today = new Date();
                  let expDate = new Date(item.expiryDate);
                  if (isNaN(expDate.getTime())) {
                    expDate = new Date();
                    expDate.setDate(today.getDate() + 5); 
                  }

                  const diffDays = Math.ceil((expDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
                  let status = 'fresh';
                  if (diffDays < 0) status = 'expired';
                  else if (diffDays <= 2) status = 'danger';
                  else if (diffDays <= 5) status = 'warning';

                  const finalData = {
                    name: safeName, category: safeCategory, qty: safeQty, unit: safeUnit, price: safePrice,
                    expiryDate: expDate.toISOString().split('T')[0],
                    daysLeft: diffDays || 0, status: status, storageTip: item.storageTip || '', healthFact: item.healthFact || '',
                    createdAt: new Date()
                  };

                  // 🔗 Naya Path
                  await addDoc(collection(db, `fridges/${fridgeId}/items`), finalData);
                } catch (fbErr) {
                  console.error(`❌ Firebase save failed:`, fbErr);
                }
              });

              await Promise.all(savePromises);
            } 
            else if (aiResult.spokenResponse) {
              speakLikeJarvis(aiResult.spokenResponse);
              showAlert(`🤖 JARVIS: "${aiResult.spokenResponse}"`, "info");
            } else {
              showAlert("⚠️ AI couldn't clearly detect food items in what you said. Try again.", "warning");
            }
            setLiveTranscript(""); 
          }
        } catch (error) {
          console.error("Voice Processing Error:", error);
          showAlert("❌ AI couldn't understand the voice. Try again.", "error");
          setLiveTranscript("");
        }
      }
    };

    recognition.onerror = (event: any) => {
      setIsListening(false);
      setLiveTranscript("");
      if(event.error !== 'no-speech') showAlert(`Voice error: ${event.error}`, "error");
    };

    recognition.onend = () => {
      setIsListening(false);
    }

    recognition.start();
  };

  const handleDeleteItem = async (id: string) => {
    try { await deleteDoc(doc(db, `fridges/${fridgeId}/items`, id)); } // 🔗 Naya Path
    catch (error) { console.error("Error deleting document: ", error); }
  };

  const handleGenerateList = () => {
    setIsGeneratingList(true);
    setTimeout(() => {
      const neededItems = inventory.filter(item => item.daysLeft <= 2 || item.qty === 0 || item.status === 'expired' || item.status === 'danger').map(item => item.name);
      if (neededItems.length > 0) setShoppingList(neededItems);
      else setShoppingList(["Milk", "Eggs", "Fresh Fruits", "Bread"]); 
      setIsGeneratingList(false);
    }, 1500); 
  };

  const handleGetRecipe = async () => {
    const availableIngredients = inventory.filter(item => item.status !== 'expired').map(item => item.name);
    if (availableIngredients.length === 0) return showAlert("Bhai fridge me saaman toh daal lo pehle! 😅", "warning");
    
    setIsGeneratingRecipe(true);
    try {
      const recipe = await generateRecipe(availableIngredients);
      setRecipeData(recipe);
      setIsRecipeModalOpen(true);
      speakLikeJarvis(`Bhai, aaj hum banayenge ${recipe.recipeName}. Ye recipe ready hai!`);
    } catch (error) {
      showAlert("Chef is busy right now. Try again! 👨‍🍳", "error");
    } finally {
      setIsGeneratingRecipe(false);
    }
  };

  // 💰 NAYA: Calculations for Analytics Dashboard
  const totalValue = inventory.reduce((acc, item) => acc + (item.price || 0), 0);
  const wastedValue = inventory.filter(i => i.status === 'expired').reduce((acc, item) => acc + (item.price || 0), 0);

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900 p-4 md:p-8 relative">
      <header className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Refrigerator className="text-blue-600 w-8 h-8" />
            Smart Fridge AI
          </h1>
          <p className="text-gray-500 text-sm mt-1">Your AI-powered inventory & shopping assistant</p>
          
          {/* 🔗 NAYA: Share Link Button */}
          <div className="mt-2 inline-flex items-center gap-2 bg-blue-50 text-blue-700 px-3 py-1 rounded-full text-xs font-medium border border-blue-100 cursor-pointer hover:bg-blue-100 transition-colors" onClick={handleShareFridge}>
            <Share2 className="w-3 h-3"/> Invite Family to Fridge
          </div>
        </div>
        
        <div className="flex gap-3 w-full md:w-auto overflow-x-auto pb-2 md:pb-0">
          <button onClick={handleGetRecipe} disabled={isGeneratingRecipe || inventory.length === 0} className={`flex-1 md:flex-none flex items-center justify-center gap-2 text-white px-4 py-2 rounded-lg font-medium transition-all shadow-sm ${isGeneratingRecipe ? 'bg-orange-400 animate-pulse' : 'bg-orange-500 hover:bg-orange-600'}`}>
            {isGeneratingRecipe ? <Loader2 className="w-5 h-5 animate-spin" /> : <ChefHat className="w-5 h-5" />} {isGeneratingRecipe ? 'Thinking...' : 'What to Cook?'}
          </button>

          <button 
            onClick={startVoiceRecognition}
            className={`flex-1 md:flex-none flex items-center justify-center gap-2 text-white px-4 py-2 rounded-lg font-medium transition-all shadow-sm
              ${isListening ? 'bg-red-500 animate-pulse' : 'bg-purple-600 hover:bg-purple-700'}`}
          >
            <Mic className="w-5 h-5" />
            {isListening ? 'Listening...' : 'Voice Add'}
          </button>

          <button onClick={() => setIsScanModalOpen(true)} className="flex-1 md:flex-none flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-medium transition-all shadow-sm">
            <Camera className="w-5 h-5" /> Scan Fridge
          </button>
          <button onClick={() => setIsAddModalOpen(true)} className="flex-1 md:flex-none flex items-center justify-center gap-2 bg-white border border-gray-200 hover:bg-gray-100 text-gray-700 px-4 py-2 rounded-lg font-medium transition-all shadow-sm">
            <Plus className="w-5 h-5" /> Add Item
          </button>
        </div>
      </header>

      {/* 💰 NAYA: ANALYTICS DASHBOARD */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
        <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center">
            <ShoppingCart className="text-blue-600 w-6 h-6"/>
          </div>
          <div>
            <p className="text-sm text-gray-500 font-medium">Total Items</p>
            <p className="text-2xl font-bold">{inventory.length}</p>
          </div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center">
            <IndianRupee className="text-green-600 w-6 h-6"/>
          </div>
          <div>
            <p className="text-sm text-gray-500 font-medium">Fridge Net Worth</p>
            <p className="text-2xl font-bold text-green-700">₹{totalValue}</p>
          </div>
        </div>
        <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center">
            <TrendingDown className="text-red-600 w-6 h-6"/>
          </div>
          <div>
            <p className="text-sm text-gray-500 font-medium">Food Waste (Money Lost)</p>
            <p className="text-2xl font-bold text-red-600">₹{wastedValue}</p>
          </div>
        </div>
      </div>

      {/* 🌟 LIVE TYPING BOX */}
      {(isListening || liveTranscript) && (
        <div className="mb-8 bg-purple-100 border border-purple-200 text-purple-900 p-4 rounded-xl flex items-center gap-4 animate-in fade-in slide-in-from-top-4">
          <div className="w-10 h-10 rounded-full bg-purple-200 flex items-center justify-center animate-pulse">
            <Mic className="w-6 h-6 text-purple-600" />
          </div>
          <div className="flex-1">
            <p className="font-bold text-sm text-purple-700 uppercase tracking-wider mb-1">Jarvis is listening...</p>
            <p className="text-lg font-medium">
              {liveTranscript || "Speak now... (e.g., 'Bhai 2 kilo aalu add kar do' ya 'Tum kaun ho?')"}
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="p-6 border-b border-gray-100 flex justify-between items-center">
            <h2 className="text-xl font-bold">Current Inventory</h2>
            <span className="text-sm text-gray-500">Shared ID: {fridgeId}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 text-gray-500 text-sm">
                  <th className="p-4 font-medium">Item Name</th>
                  <th className="p-4 font-medium">Category</th>
                  <th className="p-4 font-medium">Qty/Price</th>
                  <th className="p-4 font-medium">Status</th>
                  <th className="p-4 font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {loading ? (
                  <tr><td colSpan={5} className="p-4 text-center text-gray-500">Loading your fridge...</td></tr>
                ) : inventory.length === 0 ? (
                  <tr><td colSpan={5} className="p-4 text-center text-gray-500">Fridge is empty! Add some items.</td></tr>
                ) : (
                  inventory.map((item) => (
                    <tr key={item.id} className="hover:bg-gray-50 transition-colors">
                      <td className="p-4 font-medium text-gray-900">
                        {item.name}
                        {item.storageTip && <p className="text-xs text-blue-500 font-normal mt-0.5">{item.storageTip}</p>}
                      </td>
                      <td className="p-4 text-gray-500">{item.category}</td>
                      <td className="p-4 text-gray-700">
                        {item.qty} {item.unit}
                        <div className="text-xs font-medium text-green-600 mt-1">₹{item.price || 0}</div>
                      </td>
                      <td className="p-4">
                        {item.status === 'fresh' && <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-green-100 text-green-700">Fresh ({item.daysLeft} days)</span>}
                        {item.status === 'warning' && <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-yellow-100 text-yellow-700">{item.daysLeft} days left</span>}
                        {item.status === 'danger' && <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-red-100 text-red-700">Expires soon!</span>}
                        {item.status === 'expired' && <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-gray-800 text-white">Expired</span>}
                      </td>
                      <td className="p-4">
                        <button onClick={() => handleDeleteItem(item.id)} className="text-red-500 hover:text-red-700 transition-colors">
                          <Trash2 className="w-5 h-5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6 flex flex-col h-full">
          <div className="flex items-center gap-2 mb-6">
            <ShoppingCart className="text-purple-600 w-6 h-6" />
            <h2 className="text-xl font-bold">Smart Shopping List</h2>
          </div>
          <div className="flex-1 flex flex-col items-center justify-center text-center p-6 border-2 border-dashed border-gray-200 rounded-lg bg-gray-50">
            {shoppingList ? (
              <div className="w-full text-left flex flex-col h-full">
                <h3 className="font-medium text-gray-900 mb-3 border-b pb-2">Items to Buy:</h3>
                <ul className="flex-1 space-y-2 mb-4">
                  {shoppingList.map((item, idx) => (
                    <li key={idx} className="flex items-center gap-2 text-gray-700 bg-white p-2 rounded border border-gray-100 shadow-sm">
                      <div className="w-2 h-2 rounded-full bg-purple-500"></div>{item}
                    </li>
                  ))}
                </ul>
                <button onClick={() => setShoppingList(null)} className="w-full border border-gray-300 hover:bg-gray-100 text-gray-700 font-medium py-2 rounded-lg transition-colors mt-auto">
                  Clear List
                </button>
              </div>
            ) : (
              <>
                <ShoppingCart className="w-12 h-12 text-gray-300 mb-3" />
                <p className="text-gray-500 mb-4 text-sm">Let AI check your low stock and generate a categorized shopping list automatically.</p>
                <button onClick={handleGenerateList} disabled={isGeneratingList} className={`w-full text-white font-medium py-2.5 rounded-lg transition-colors shadow-sm ${isGeneratingList ? 'bg-purple-400 cursor-not-allowed' : 'bg-purple-600 hover:bg-purple-700'}`}>
                  {isGeneratingList ? <span className="flex items-center justify-center gap-2"><Loader2 className="w-5 h-5 animate-spin" /> Analyzing Fridge...</span> : 'Generate with AI'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {isRecipeModalOpen && recipeData && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-200">
            <div className="sticky top-0 bg-orange-500 text-white p-6 flex justify-between items-center z-10">
              <div><h3 className="text-2xl font-bold flex items-center gap-2"><ChefHat className="w-8 h-8"/> {recipeData.recipeName}</h3><p className="text-orange-100 flex items-center gap-1 mt-1"><Clock className="w-4 h-4"/> Ready in {recipeData.prepTime}</p></div>
              <button onClick={() => setIsRecipeModalOpen(false)} className="text-orange-100 hover:text-white bg-orange-600 p-2 rounded-full"><X className="w-6 h-6" /></button>
            </div>
            <div className="p-6">
              <div className="grid md:grid-cols-2 gap-6 mb-8">
                <div className="bg-green-50 p-4 rounded-xl border border-green-100"><h4 className="font-bold text-green-800 mb-2 flex items-center gap-2"><CheckCircle2 className="w-5 h-5"/> Using from Fridge:</h4><ul className="list-disc pl-5 text-green-700 space-y-1">{recipeData.ingredientsToUse.map((item: string, i: number) => <li key={i}>{item}</li>)}</ul></div>
                <div className="bg-blue-50 p-4 rounded-xl border border-blue-100"><h4 className="font-bold text-blue-800 mb-2 flex items-center gap-2"><Plus className="w-5 h-5"/> Extra Staples Needed:</h4><ul className="list-disc pl-5 text-blue-700 space-y-1">{recipeData.extraPantryItems.map((item: string, i: number) => <li key={i}>{item}</li>)}</ul></div>
              </div>
              <div>
                <h4 className="text-xl font-bold text-gray-900 mb-4 border-b pb-2">Cooking Steps 🍳</h4>
                <div className="space-y-4">{recipeData.steps.map((step: string, i: number) => (<div key={i} className="flex gap-4"><div className="flex-shrink-0 w-8 h-8 rounded-full bg-orange-100 text-orange-600 flex items-center justify-center font-bold">{i + 1}</div><p className="text-gray-700 pt-1 leading-relaxed">{step}</p></div>))}</div>
              </div>
            </div>
            <div className="p-4 bg-gray-50 border-t border-gray-100 text-center text-sm text-gray-500">Bon Appétit! Enjoy your smart meal. 🍽️</div>
          </div>
        </div>
      )}

      {isAddModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center"><h3 className="text-xl font-bold">Add New Item</h3><button onClick={() => setIsAddModalOpen(false)} className="text-gray-400 hover:text-gray-600"><X className="w-6 h-6" /></button></div>
            <form onSubmit={handleAddItem} className="p-6 space-y-4">
              <div><label className="block text-sm font-medium text-gray-700 mb-1">Item Name</label><input required type="text" value={newItem.name} onChange={(e) => setNewItem({...newItem, name: e.target.value})} placeholder="e.g. Apples, Milk" className="w-full border border-gray-300 rounded-lg px-4 py-2 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none" /></div>
              <div className="grid grid-cols-2 gap-4">
                <div><label className="block text-sm font-medium text-gray-700 mb-1">Quantity</label><input required type="number" value={newItem.qty} onChange={(e) => setNewItem({...newItem, qty: e.target.value})} placeholder="0" className="w-full border border-gray-300 rounded-lg px-4 py-2 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none" /></div>
                <div><label className="block text-sm font-medium text-gray-700 mb-1">Unit</label><select value={newItem.unit} onChange={(e) => setNewItem({...newItem, unit: e.target.value})} className="w-full border border-gray-300 rounded-lg px-4 py-2 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"><option value="kg">kg</option><option value="L">Liters</option><option value="pcs">Pieces</option><option value="packets">Packets</option><option value="grams">Grams</option><option value="ml">ml</option></select></div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div><label className="block text-sm font-medium text-gray-700 mb-1">Price (₹)</label><input type="number" placeholder="e.g. 50" value={newItem.price} onChange={(e) => setNewItem({...newItem, price: e.target.value})} className="w-full border border-gray-300 rounded-lg px-4 py-2 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none" /></div>
                <div><label className="block text-sm font-medium text-gray-700 mb-1">Category</label><select value={newItem.category} onChange={(e) => setNewItem({...newItem, category: e.target.value})} className="w-full border border-gray-300 rounded-lg px-4 py-2 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white"><option>Dairy</option><option>Vegetables</option><option>Fruits</option><option>Beverages</option><option>Meat</option><option>Seafood</option><option>Condiments</option><option>Leftovers</option><option>Frozen Foods</option><option>Snacks</option></select></div>
              </div>
              <div><label className="block text-sm font-medium text-gray-700 mb-1">Expiry Date</label><input required type="date" value={newItem.expiryDate} onChange={(e) => setNewItem({...newItem, expiryDate: e.target.value})} className="w-full border border-gray-300 rounded-lg px-4 py-2 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none" /></div>
              <button type="submit" className="w-full bg-blue-600 hover:bg-blue-700 font-medium py-2.5 rounded-lg transition-colors mt-4 text-white">Save Item to Fridge</button>
            </form>
          </div>
        </div>
      )}

      {isScanModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center"><h3 className="text-xl font-bold flex items-center gap-2"><Camera className="w-6 h-6 text-blue-600"/> Scan with AI</h3><button onClick={() => !isScanning && setIsScanModalOpen(false)} className="text-gray-400 hover:text-gray-600"><X className="w-6 h-6" /></button></div>
            <div className="p-6">
              <input type="file" accept="image/*" className="hidden" ref={fileInputRef} onChange={handleImageUpload} />
              <div onClick={() => !isScanning && fileInputRef.current?.click()} className={`border-2 border-dashed rounded-xl p-8 flex flex-col items-center justify-center text-center transition-colors ${isScanning ? 'border-blue-400 bg-blue-50 cursor-not-allowed' : 'border-gray-300 bg-gray-50 hover:bg-gray-100 cursor-pointer group'}`}>
                {isScanning ? (<><Loader2 className="w-12 h-12 text-blue-500 mb-3 animate-spin" /><p className="font-medium text-blue-700 mb-1">AI is scanning your image...</p><p className="text-sm text-blue-500">Extracting items and expiry dates</p></>) : (<><UploadCloud className="w-12 h-12 text-gray-400 group-hover:text-blue-500 mb-3 transition-colors" /><p className="font-medium text-gray-700 mb-1">Click to upload receipt or fridge photo</p><p className="text-sm text-gray-500">Gemini AI will automatically extract items & price</p></>)}
              </div>
              <button onClick={() => !isScanning && fileInputRef.current?.click()} disabled={isScanning} className={`w-full font-medium py-2.5 rounded-lg transition-colors mt-6 flex justify-center items-center gap-2 text-white ${isScanning ? 'bg-blue-400 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-700'}`}>{isScanning ? 'Processing Image...' : 'Select Image to Analyze'}</button>
            </div>
          </div>
        </div>
      )}

      {/* 🌟 BEAUTIFUL CUSTOM ALERT POPUP */}
      {alertConfig.show && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden animate-in zoom-in-95 duration-200 p-6 text-center border-t-4 border-blue-500">
            <div className="flex justify-center mb-4">
              {alertConfig.type === 'success' && <CheckCircle2 className="w-16 h-16 text-green-500" />}
              {alertConfig.type === 'error' && <AlertTriangle className="w-16 h-16 text-red-500" />}
              {alertConfig.type === 'warning' && <Info className="w-16 h-16 text-yellow-500" />}
              {alertConfig.type === 'info' && <Info className="w-16 h-16 text-blue-500" />}
            </div>
            <h3 className="text-xl font-bold text-gray-900 mb-2">
              {alertConfig.type === 'success' ? 'Awesome!' : alertConfig.type === 'error' ? 'Oops!' : alertConfig.type === 'info' ? 'Jarvis Says' : 'Notice'}
            </h3>
            <p className="text-gray-600 mb-6">{alertConfig.message}</p>
            <button 
              onClick={() => setAlertConfig({ show: false, message: '', type: 'success' })}
              className={`w-full font-bold py-3 rounded-xl transition-colors text-white 
                ${alertConfig.type === 'success' ? 'bg-green-500 hover:bg-green-600' : 
                  alertConfig.type === 'error' ? 'bg-red-500 hover:bg-red-600' : 
                  alertConfig.type === 'info' ? 'bg-blue-500 hover:bg-blue-600' : 'bg-yellow-500 hover:bg-yellow-600'}`}
            >
              Okay, Got it!
            </button>
          </div>
        </div>
      )}

    </div>
  );
}