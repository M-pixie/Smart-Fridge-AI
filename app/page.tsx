"use client";

import React, { useState, useEffect, useRef } from 'react';
import { 
  Refrigerator, ShoppingCart, Camera, Plus, AlertTriangle, 
  CheckCircle2, Clock, X, UploadCloud, Trash2, Loader2, 
  Info, Mic, ChefHat, Share2, TrendingDown, IndianRupee 
} from 'lucide-react';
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

  // Family Sharing Fridge ID State
  const [fridgeId, setFridgeId] = useState<string>('my-fridge');

  const [recipeData, setRecipeData] = useState<any>(null);
  const [isRecipeModalOpen, setIsRecipeModalOpen] = useState(false);
  const [isGeneratingRecipe, setIsGeneratingRecipe] = useState(false);

  // New Item State with Price
  const [newItem, setNewItem] = useState({
    name: '', qty: '', unit: 'kg', category: 'Vegetables', expiryDate: '', price: ''
  });

  const showAlert = (message: string, type: 'success' | 'error' | 'warning' | 'info' = 'success') => {
    setAlertConfig({ show: true, message, type });
  };

  const speakLikeJarvis = (text: string) => {
    if ('speechSynthesis' in window) {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1.0; // Slightly faster for professional tone
      utterance.pitch = 1;
      
      const voices = window.speechSynthesis.getVoices();
      // Prefer a standard English voice
      const englishVoice = voices.find(v => v.lang.includes('en-US') || v.name.includes('English'));
      if (englishVoice) utterance.voice = englishVoice;

      window.speechSynthesis.speak(utterance);
    }
  };

  const handleShareFridge = () => {
    const link = window.location.href;
    navigator.clipboard.writeText(link);
    showAlert("Link copied to clipboard. You can now share this with your family.", "success");
  };

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    let currentFridgeId = urlParams.get('fridge');
    
    if (!currentFridgeId) {
      currentFridgeId = 'FRIDGE-' + Math.random().toString(36).substring(2, 8).toUpperCase();
      window.history.pushState({}, '', `?fridge=${currentFridgeId}`);
    }
    setFridgeId(currentFridgeId);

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
    if (!newItem.name || !newItem.qty || !newItem.expiryDate) return showAlert("Please complete all required fields.", "warning");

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
      price: Number(newItem.price) || 0,
      daysLeft: diffDays,
      status: status,
      createdAt: new Date()
    };

    setIsAddModalOpen(false);
    setNewItem({ name: '', qty: '', unit: 'kg', category: 'Vegetables', expiryDate: '', price: '' });

    try {
      await addDoc(collection(db, `fridges/${fridgeId}/items`), itemDataToSave);
      showAlert(`Successfully added ${itemDataToSave.name} to inventory.`, "success");
    } catch (error) {
      console.error("Firebase error: ", error);
      showAlert("System error: Failed to save item. Please check your connection.", "error");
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
            showAlert(`Analysis Complete. Identified ${aiResult.items.length} items. Updating inventory...`, "success");

            const savePromises = aiResult.items.map(async (item: any, index: number) => {
              try {
                const safeName = item.name ? String(item.name) : `Detected Item ${index + 1}`;
                const safeCategory = item.category ? String(item.category) : 'Pantry';
                const safeQty = Number(item.qty) || 1; 
                const safeUnit = item.unit ? String(item.unit) : 'pcs';
                const safePrice = Number(item.price) || 0; 
                const safeStorageTip = item.storageTip ? String(item.storageTip) : 'Store in a cool, dry place.';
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

                await addDoc(collection(db, `fridges/${fridgeId}/items`), finalData);
              } catch (fbErr) {
                console.error(`Firebase save failed for item:`, item, fbErr);
              }
            });

            await Promise.all(savePromises);
          } else {
            showAlert("Analysis Warning: Could not clearly identify items. Please try a clearer image.", "warning");
            setIsScanning(false);
          }
        } catch (error) {
          console.error("Scanning Error:", error);
          showAlert("System Error: Image analysis failed. Please try again.", "error");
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
      showAlert("Browser Error: Voice recognition is not supported. Please use Chrome.", "warning");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'en-US'; // Changed to US English for professional context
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
          setLiveTranscript("Processing voice command...");
          const aiResult = await analyzeVoiceText(currentTranscript);
          
          if (aiResult) {
            if (aiResult.items && Array.isArray(aiResult.items) && aiResult.items.length > 0) {
              if (aiResult.spokenResponse) {
                speakLikeJarvis(aiResult.spokenResponse);
                showAlert(`Assistant: "${aiResult.spokenResponse}"`, "success");
              } else {
                showAlert(`Command Processed. Added ${aiResult.items.length} items.`, "success");
              }

              const savePromises = aiResult.items.map(async (item: any, index: number) => {
                try {
                  const safeName = item.name ? String(item.name) : `Detected Item ${index + 1}`;
                  const safeCategory = item.category ? String(item.category) : 'Pantry';
                  const safeQty = Number(item.qty) || 1; 
                  const safeUnit = item.unit ? String(item.unit) : 'pcs';
                  const safePrice = Number(item.price) || 0; 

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

                  await addDoc(collection(db, `fridges/${fridgeId}/items`), finalData);
                } catch (fbErr) {
                  console.error(`Firebase save failed:`, fbErr);
                }
              });

              await Promise.all(savePromises);
            } 
            else if (aiResult.spokenResponse) {
              speakLikeJarvis(aiResult.spokenResponse);
              showAlert(`Assistant: "${aiResult.spokenResponse}"`, "info");
            } else {
              showAlert("Analysis Warning: Could not identify food items in voice command. Please retry.", "warning");
            }
            setLiveTranscript(""); 
          }
        } catch (error) {
          console.error("Voice Processing Error:", error);
          showAlert("System Error: Could not process voice command.", "error");
          setLiveTranscript("");
        }
      }
    };

    recognition.onerror = (event: any) => {
      setIsListening(false);
      setLiveTranscript("");
      if(event.error !== 'no-speech') showAlert(`System Error: ${event.error}`, "error");
    };

    recognition.onend = () => {
      setIsListening(false);
    }

    recognition.start();
  };

  const handleDeleteItem = async (id: string) => {
    try { await deleteDoc(doc(db, `fridges/${fridgeId}/items`, id)); }
    catch (error) { console.error("Error deleting document: ", error); }
  };

  const handleGenerateList = () => {
    setIsGeneratingList(true);
    setTimeout(() => {
      const neededItems = inventory.filter(item => item.daysLeft <= 2 || item.qty === 0 || item.status === 'expired' || item.status === 'danger').map(item => item.name);
      if (neededItems.length > 0) setShoppingList(neededItems);
      else setShoppingList(["Milk", "Eggs", "Fresh Fruits", "Bread" ,"Rice" , "Juice", "Cold drink" , "Vegetables" , "Cake", "Much more.."]); 
      setIsGeneratingList(false);
    }, 1500); 
  };

  const handleGetRecipe = async () => {
    const availableIngredients = inventory.filter(item => item.status !== 'expired').map(item => item.name);
    if (availableIngredients.length === 0) return showAlert("Inventory is empty. Please add items to generate a recipe.", "warning");
    
    setIsGeneratingRecipe(true);
    try {
      const recipe = await generateRecipe(availableIngredients);
      setRecipeData(recipe);
      setIsRecipeModalOpen(true);
      speakLikeJarvis(`I have prepared a recipe for ${recipe.recipeName}. It is ready for viewing.`);
    } catch (error) {
      showAlert("Service Busy: The chef is currently unavailable. Please try again later.", "error");
    } finally {
      setIsGeneratingRecipe(false);
    }
  };

  const totalValue = inventory.reduce((acc, item) => acc + (item.price || 0), 0);
  const wastedValue = inventory.filter(i => i.status === 'expired').reduce((acc, item) => acc + (item.price || 0), 0);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 p-4 md:p-8 relative font-sans">
      <header className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-6 border-b border-gray-200 pb-6">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-3 tracking-tight text-slate-900">
            <Refrigerator className="text-blue-600 w-8 h-8" />
            SMART FRIDGE DETECTOR
          </h1>
          <p className="text-slate-500 text-sm mt-1 uppercase tracking-wide font-medium">Intelligent Inventory & Culinary Assistant</p>
          
          <div className="mt-3 inline-flex items-center gap-2 bg-white text-blue-700 px-4 py-1.5 border border-blue-200 cursor-pointer hover:bg-blue-50 transition-colors text-xs font-semibold uppercase tracking-wider shadow-sm" onClick={handleShareFridge}>
            <Share2 className="w-3 h-3"/> Share Access Link
          </div>
        </div>
        
        <div className="flex gap-4 w-full md:w-auto overflow-x-auto pb-2 md:pb-0">
          <button onClick={handleGetRecipe} disabled={isGeneratingRecipe || inventory.length === 0} className={`flex-1 md:flex-none flex items-center justify-center gap-2 text-white px-5 py-2.5 font-medium transition-all shadow-sm uppercase text-xs tracking-wider ${isGeneratingRecipe ? 'bg-orange-400 animate-pulse' : 'bg-orange-600 hover:bg-orange-700'}`}>
            {isGeneratingRecipe ? <Loader2 className="w-4 h-4 animate-spin" /> : <ChefHat className="w-4 h-4" />} {isGeneratingRecipe ? 'PROCESSING...' : 'GENERATE RECIPE'}
          </button>

          <button 
            onClick={startVoiceRecognition}
            className={`flex-1 md:flex-none flex items-center justify-center gap-2 text-white px-5 py-2.5 font-medium transition-all shadow-sm uppercase text-xs tracking-wider
              ${isListening ? 'bg-red-500 animate-pulse' : 'bg-indigo-600 hover:bg-indigo-700'}`}
          >
            <Mic className="w-4 h-4" />
            {isListening ? 'LISTENING...' : 'VOICE COMMAND'}
          </button>

          <button onClick={() => setIsScanModalOpen(true)} className="flex-1 md:flex-none flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 font-medium transition-all shadow-sm uppercase text-xs tracking-wider">
            <Camera className="w-4 h-4" /> SCAN ITEMS
          </button>
          <button onClick={() => setIsAddModalOpen(true)} className="flex-1 md:flex-none flex items-center justify-center gap-2 bg-white border border-gray-300 hover:bg-gray-50 text-slate-700 px-5 py-2.5 font-medium transition-all shadow-sm uppercase text-xs tracking-wider">
            <Plus className="w-4 h-4" /> MANUAL ADD
          </button>
        </div>
      </header>

      {/* ANALYTICS DASHBOARD */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <div className="bg-white p-6 border border-gray-200 shadow-sm flex items-center gap-5">
          <div className="w-12 h-12 bg-blue-50 border border-blue-100 flex items-center justify-center">
            <ShoppingCart className="text-blue-600 w-5 h-5"/>
          </div>
          <div>
            <p className="text-xs text-slate-500 font-bold uppercase tracking-wider">Total Inventory</p>
            <p className="text-3xl font-bold text-slate-900">{inventory.length}</p>
          </div>
        </div>
        <div className="bg-white p-6 border border-gray-200 shadow-sm flex items-center gap-5">
          <div className="w-12 h-12 bg-emerald-50 border border-emerald-100 flex items-center justify-center">
            <IndianRupee className="text-emerald-600 w-5 h-5"/>
          </div>
          <div>
            <p className="text-xs text-slate-500 font-bold uppercase tracking-wider">Total Value</p>
            <p className="text-3xl font-bold text-emerald-700">₹{totalValue}</p>
          </div>
        </div>
        <div className="bg-white p-6 border border-gray-200 shadow-sm flex items-center gap-5">
          <div className="w-12 h-12 bg-rose-50 border border-rose-100 flex items-center justify-center">
            <TrendingDown className="text-rose-600 w-5 h-5"/>
          </div>
          <div>
            <p className="text-xs text-slate-500 font-bold uppercase tracking-wider">Value at Risk</p>
            <p className="text-3xl font-bold text-rose-600">₹{wastedValue}</p>
          </div>
        </div>
      </div>

      {/* LIVE TYPING BOX */}
      {(isListening || liveTranscript) && (
        <div className="mb-8 bg-indigo-50 border border-indigo-200 text-indigo-900 p-6 flex items-center gap-5 animate-in fade-in slide-in-from-top-4">
          <div className="w-10 h-10 bg-indigo-100 border border-indigo-200 flex items-center justify-center animate-pulse">
            <Mic className="w-5 h-5 text-indigo-600" />
          </div>
          <div className="flex-1">
            <p className="font-bold text-xs text-indigo-700 uppercase tracking-wider mb-1">System Status: Active Listening</p>
            <p className="text-lg font-medium font-mono">
              {liveTranscript || "Awaiting command... (e.g., 'Add 2kg potatoes' or 'Identify this item')"}
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 bg-white border border-gray-200 shadow-sm">
          <div className="p-5 border-b border-gray-200 flex justify-between items-center bg-gray-50/50">
            <h2 className="text-lg font-bold text-slate-800 uppercase tracking-wide">Inventory Log</h2>
            <span className="text-xs font-mono text-slate-500 bg-white px-2 py-1 border border-gray-200">ID: {fridgeId}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-white text-slate-500 text-xs uppercase tracking-wider border-b border-gray-200">
                  <th className="p-5 font-semibold">Item Name</th>
                  <th className="p-5 font-semibold">Category</th>
                  <th className="p-5 font-semibold">Details</th>
                  <th className="p-5 font-semibold">Status</th>
                  <th className="p-5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {loading ? (
                  <tr><td colSpan={5} className="p-8 text-center text-slate-500 italic">Initializing database connection...</td></tr>
                ) : inventory.length === 0 ? (
                  <tr><td colSpan={5} className="p-8 text-center text-slate-500 italic">No items recorded. Begin by adding inventory.</td></tr>
                ) : (
                  inventory.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50 transition-colors group">
                      <td className="p-5 font-medium text-slate-900">
                        {item.name}
                        {item.storageTip && <p className="text-[10px] text-blue-600 font-medium mt-1 uppercase tracking-wide">{item.storageTip}</p>}
                      </td>
                      <td className="p-5 text-slate-600 text-sm">{item.category}</td>
                      <td className="p-5 text-slate-700">
                        <span className="font-mono text-sm">{item.qty} {item.unit}</span>
                        <div className="text-xs font-medium text-emerald-600 mt-1">₹{item.price || 0}</div>
                      </td>
                      <td className="p-5">
                        {item.status === 'fresh' && <span className="inline-flex items-center px-2 py-1 text-[10px] font-bold uppercase tracking-wide bg-emerald-50 text-emerald-700 border border-emerald-100">Fresh ({item.daysLeft}d)</span>}
                        {item.status === 'warning' && <span className="inline-flex items-center px-2 py-1 text-[10px] font-bold uppercase tracking-wide bg-amber-50 text-amber-700 border border-amber-100">{item.daysLeft}d Remaining</span>}
                        {item.status === 'danger' && <span className="inline-flex items-center px-2 py-1 text-[10px] font-bold uppercase tracking-wide bg-rose-50 text-rose-700 border border-rose-100">Critical</span>}
                        {item.status === 'expired' && <span className="inline-flex items-center px-2 py-1 text-[10px] font-bold uppercase tracking-wide bg-gray-100 text-gray-600 border border-gray-200">Expired</span>}
                      </td>
                      <td className="p-5 text-right">
                        <button onClick={() => handleDeleteItem(item.id)} className="text-gray-400 hover:text-rose-600 transition-colors p-2 hover:bg-rose-50">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-gray-200 shadow-sm p-6 flex flex-col h-full">
          <div className="flex items-center gap-3 mb-6 pb-4 border-b border-gray-100">
            <ShoppingCart className="text-purple-600 w-5 h-5" />
            <h2 className="text-lg font-bold uppercase tracking-wide">Procurement List</h2>
          </div>
          <div className="flex-1 flex flex-col">
            {shoppingList ? (
              <div className="w-full text-left flex flex-col h-full">
                <ul className="flex-1 space-y-3 mb-6">
                  {shoppingList.map((item, idx) => (
                    <li key={idx} className="flex items-center gap-3 text-slate-700 bg-gray-50 px-4 py-3 border border-gray-200 shadow-sm">
                      <div className="w-1.5 h-1.5 bg-purple-600"></div>
                      <span className="font-medium text-sm">{item}</span>
                    </li>
                  ))}
                </ul>
                <button onClick={() => setShoppingList(null)} className="w-full border border-gray-300 hover:bg-gray-50 text-slate-700 font-bold text-xs uppercase tracking-wider py-3 transition-colors mt-auto">
                  Clear List
                </button>
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-8 border border-dashed border-gray-300 bg-gray-50/50">
                <ShoppingCart className="w-10 h-10 text-gray-300 mb-4" />
                <p className="text-slate-500 mb-6 text-sm">System can analyze inventory levels to generate optimized procurement lists.</p>
                <button onClick={handleGenerateList} disabled={isGeneratingList} className={`w-full text-white font-bold text-xs uppercase tracking-wider py-3 transition-colors shadow-sm ${isGeneratingList ? 'bg-purple-400 cursor-not-allowed' : 'bg-purple-600 hover:bg-purple-700'}`}>
                  {isGeneratingList ? <span className="flex items-center justify-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> ANALYZING...</span> : 'GENERATE VIA AI'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {isRecipeModalOpen && recipeData && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-200">
            <div className="sticky top-0 bg-white border-b border-gray-200 p-6 flex justify-between items-center z-10">
              <div>
                <h3 className="text-xl font-bold flex items-center gap-3 text-slate-900"><ChefHat className="w-6 h-6 text-orange-600"/> {recipeData.recipeName}</h3>
                <p className="text-slate-500 flex items-center gap-2 mt-1 text-sm"><Clock className="w-4 h-4"/> Estimated Time: {recipeData.prepTime}</p>
              </div>
              <button onClick={() => setIsRecipeModalOpen(false)} className="text-gray-400 hover:text-gray-900 p-2 hover:bg-gray-100 transition-colors"><X className="w-6 h-6" /></button>
            </div>
            <div className="p-8">
              <div className="grid md:grid-cols-2 gap-8 mb-10">
                <div className="bg-emerald-50/50 p-6 border border-emerald-100">
                  <h4 className="font-bold text-emerald-800 mb-4 flex items-center gap-2 text-xs uppercase tracking-wider"><CheckCircle2 className="w-4 h-4"/> Available Inventory</h4>
                  <ul className="list-disc pl-5 text-emerald-900 space-y-2 text-sm">{recipeData.ingredientsToUse.map((item: string, i: number) => <li key={i}>{item}</li>)}</ul>
                </div>
                <div className="bg-blue-50/50 p-6 border border-blue-100">
                  <h4 className="font-bold text-blue-800 mb-4 flex items-center gap-2 text-xs uppercase tracking-wider"><Plus className="w-4 h-4"/> Pantry Requirements</h4>
                  <ul className="list-disc pl-5 text-blue-900 space-y-2 text-sm">{recipeData.extraPantryItems.map((item: string, i: number) => <li key={i}>{item}</li>)}</ul>
                </div>
              </div>
              <div>
                <h4 className="text-lg font-bold text-slate-900 mb-6 border-b border-gray-200 pb-3 uppercase tracking-wide">Preparation Protocol</h4>
                <div className="space-y-6">
                  {recipeData.steps.map((step: string, i: number) => (
                    <div key={i} className="flex gap-5">
                      <div className="flex-shrink-0 w-8 h-8 bg-orange-50 text-orange-600 border border-orange-200 flex items-center justify-center font-bold text-sm">{i + 1}</div>
                      <p className="text-slate-700 pt-1 leading-relaxed text-sm">{step}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <div className="p-5 bg-gray-50 border-t border-gray-200 text-center text-xs text-slate-500 font-mono uppercase tracking-wide">
              Culinary Algorithm Output • Verified by Gemini AI
            </div>
          </div>
        </div>
      )}

      {isAddModalOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white shadow-2xl w-full max-w-md animate-in fade-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-gray-200 flex justify-between items-center bg-gray-50/50">
              <h3 className="text-lg font-bold uppercase tracking-wide text-slate-800">Manual Entry</h3>
              <button onClick={() => setIsAddModalOpen(false)} className="text-gray-400 hover:text-gray-900"><X className="w-5 h-5" /></button>
            </div>
            <form onSubmit={handleAddItem} className="p-8 space-y-6">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-2">Item Name</label>
                <input required type="text" value={newItem.name} onChange={(e) => setNewItem({...newItem, name: e.target.value})} placeholder="e.g. Fuji Apples" className="w-full border border-gray-300 px-4 py-3 text-sm focus:ring-1 focus:ring-blue-500 focus:border-blue-500 outline-none transition-colors placeholder:text-gray-300" />
              </div>
              <div className="grid grid-cols-2 gap-6">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-2">Quantity</label>
                  <input required type="number" value={newItem.qty} onChange={(e) => setNewItem({...newItem, qty: e.target.value})} placeholder="0" className="w-full border border-gray-300 px-4 py-3 text-sm focus:ring-1 focus:ring-blue-500 focus:border-blue-500 outline-none transition-colors" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-2">Unit</label>
                  <select value={newItem.unit} onChange={(e) => setNewItem({...newItem, unit: e.target.value})} className="w-full border border-gray-300 px-4 py-3 text-sm focus:ring-1 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white">
                    <option value="kg">KG</option>
                    <option value="L">Liters</option>
                    <option value="pcs">Pieces</option>
                    <option value="packets">Packets</option>
                    <option value="grams">Grams</option>
                    <option value="ml">ML</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-6">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-2">Price (₹)</label>
                  <input type="number" placeholder="0.00" value={newItem.price} onChange={(e) => setNewItem({...newItem, price: e.target.value})} className="w-full border border-gray-300 px-4 py-3 text-sm focus:ring-1 focus:ring-blue-500 focus:border-blue-500 outline-none transition-colors" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-2">Category</label>
                  <select value={newItem.category} onChange={(e) => setNewItem({...newItem, category: e.target.value})} className="w-full border border-gray-300 px-4 py-3 text-sm focus:ring-1 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white">
                    <option>Dairy</option><option>Vegetables</option><option>Fruits</option><option>Beverages</option><option>Meat</option><option>Seafood</option><option>Condiments</option><option>Leftovers</option><option>Frozen Foods</option><option>Snacks</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wide mb-2">Expiry Date</label>
                <input required type="date" value={newItem.expiryDate} onChange={(e) => setNewItem({...newItem, expiryDate: e.target.value})} className="w-full border border-gray-300 px-4 py-3 text-sm focus:ring-1 focus:ring-blue-500 focus:border-blue-500 outline-none transition-colors text-slate-700" />
              </div>
              <button type="submit" className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs uppercase tracking-wider py-4 transition-colors shadow-sm">Confirm Entry</button>
            </form>
          </div>
        </div>
      )}

      {isScanModalOpen && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white shadow-2xl w-full max-w-md animate-in fade-in zoom-in-95 duration-200">
            <div className="p-6 border-b border-gray-200 flex justify-between items-center bg-gray-50/50">
              <h3 className="text-lg font-bold uppercase tracking-wide text-slate-800 flex items-center gap-2"><Camera className="w-5 h-5 text-blue-600"/> AI Visual Analysis</h3>
              <button onClick={() => !isScanning && setIsScanModalOpen(false)} className="text-gray-400 hover:text-gray-900"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-8">
              <input type="file" accept="image/*" className="hidden" ref={fileInputRef} onChange={handleImageUpload} />
              <div onClick={() => !isScanning && fileInputRef.current?.click()} className={`border border-dashed p-10 flex flex-col items-center justify-center text-center transition-all duration-300 ${isScanning ? 'border-blue-400 bg-blue-50 cursor-not-allowed' : 'border-gray-300 bg-gray-50 hover:bg-white hover:border-blue-500 cursor-pointer group'}`}>
                {isScanning ? (
                  <>
                    <Loader2 className="w-10 h-10 text-blue-600 mb-4 animate-spin" />
                    <p className="font-bold text-blue-700 text-sm uppercase tracking-wide mb-2">Analyzing Visual Data...</p>
                    <p className="text-xs text-blue-500 font-mono">Extracting object metadata & expiration dates</p>
                  </>
                ) : (
                  <>
                    <UploadCloud className="w-10 h-10 text-gray-400 group-hover:text-blue-600 mb-4 transition-colors" />
                    <p className="font-bold text-slate-700 text-sm uppercase tracking-wide mb-2">Upload Source Image</p>
                    <p className="text-xs text-slate-400">Supports Receipts, Fridge Interiors & Packaging</p>
                  </>
                )}
              </div>
              <button onClick={() => !isScanning && fileInputRef.current?.click()} disabled={isScanning} className={`w-full font-bold text-xs uppercase tracking-wider py-4 transition-colors mt-6 flex justify-center items-center gap-2 text-white ${isScanning ? 'bg-blue-400 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-700'}`}>
                {isScanning ? 'PROCESSING DATA...' : 'INITIATE UPLOAD'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CUSTOM ALERT POPUP */}
      {alertConfig.show && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <div className="bg-white shadow-2xl w-full max-w-sm animate-in zoom-in-95 duration-200 p-8 text-center border-t-4 border-blue-600">
            <div className="flex justify-center mb-6">
              {alertConfig.type === 'success' && <CheckCircle2 className="w-12 h-12 text-emerald-500" />}
              {alertConfig.type === 'error' && <AlertTriangle className="w-12 h-12 text-rose-500" />}
              {alertConfig.type === 'warning' && <Info className="w-12 h-12 text-amber-500" />}
              {alertConfig.type === 'info' && <Info className="w-12 h-12 text-blue-500" />}
            </div>
            <h3 className="text-lg font-bold text-slate-900 mb-3 uppercase tracking-wide">
              {alertConfig.type === 'success' ? 'Operation Successful' : alertConfig.type === 'error' ? 'System Error' : alertConfig.type === 'info' ? 'System Notification' : 'Attention Required'}
            </h3>
            <p className="text-slate-600 mb-8 text-sm leading-relaxed">{alertConfig.message}</p>
            <button 
              onClick={() => setAlertConfig({ show: false, message: '', type: 'success' })}
              className={`w-full font-bold py-3 text-xs uppercase tracking-wider text-white transition-colors
                ${alertConfig.type === 'success' ? 'bg-emerald-600 hover:bg-emerald-700' : 
                  alertConfig.type === 'error' ? 'bg-rose-600 hover:bg-rose-700' : 
                  alertConfig.type === 'info' ? 'bg-blue-600 hover:bg-blue-700' : 'bg-amber-500 hover:bg-amber-600'}`}
            >
              Acknowledge
            </button>
          </div>
        </div>
      )}
    </div>
  );
}