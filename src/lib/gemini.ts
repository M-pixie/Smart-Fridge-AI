import { GoogleGenerativeAI } from "@google/generative-ai";

// Tumhari asali key lagadi hai 
const genAI = new GoogleGenerativeAI("AIzaSyD097ZGgRijKbLQb3pUfndplK9usPYFWsg");

export const analyzeImage = async (base64String: string) => {
  console.log("🧠 1. AI Engine Started with Aggressive Logic & Pricing...");
  try {
    const model = genAI.getGenerativeModel({ model: "gemini-flash-latest" });

    const mimeType = base64String.split(";")[0].split(":")[1] || "image/jpeg";
    const base64Data = base64String.split(",")[1];

    // YAHAN LOGIC STRONG KIYA HAI 🔥 (Added Price Tracking)
    const prompt = `
      You are a highly advanced Smart Fridge AI Assistant and Expense Tracker. Your job is to deeply scan this image (Fridge interior or Grocery Receipt) and extract EVERY possible item. Do not skip anything!

      CRITICAL RULES FOR FRIDGE IMAGES (INDIAN CONTEXT):
      1. Aggressive Scanning: Look into every shelf, basket, and door rack.
      2. Transparent Bags/Nets: If you see food inside polythene bags or mesh nets, GUESS the vegetable or fruit based on its color and shape (e.g., "Leafy Greens", "Lemons", "Tomatoes").
      3. Opaque Containers: If you see steel boxes (dabbas), tupperware, or covered bowls, list them! Assume they contain leftovers or prep items. Name them like "Steel Container (Leftovers)" or "Bowl of food".
      4. Bottles & Jars: Detect small jars, sauce bottles, and packets on the door shelves.
      5. Quantities & PRICE (NEW): Estimate visually. Based on the item and quantity, estimate its current Indian market price in INR (Rupees).

      Strictly follow these JSON categories: Dairy, Vegetables, Fruits, Beverages, Meat & Poultry, Seafood, Condiments, Leftovers, Frozen Foods, Snacks, Pantry.

      Return ONLY a valid JSON object like this:
      {
        "items": [
          {
            "name": "Item Name (e.g., Green Veggies in Bag, Steel Container)",
            "category": "Category Name",
            "qty": 1,
            "unit": "kg/L/pcs/bags/boxes",
            "price": 50,
            "expiryDate": "YYYY-MM-DD",
            "storageTip": "Keep in the crisper drawer",
            "healthFact": "High in Vitamin C"
          }
        ]
      }
    `;

    const result = await model.generateContent([
      prompt,
      {
        inlineData: {
          data: base64Data,
          mimeType: mimeType,
        },
      },
    ]);

    let responseText = result.response.text();
    
    // 🛡️ JSON Purifier: AI agar kachra text bhej de toh usko saaf karke sirf JSON nikalega
    const jsonMatch = responseText.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      responseText = jsonMatch[0];
    }
    
    return JSON.parse(responseText);

  } catch (error) {
    console.error("🚨 AI Analysis Error (GEMINI):", error);
    throw error;
  }
};

// 🎙️ NAYA SMART VOICE AI FUNCTION (Add Items + General Q&A + Pricing)
export const analyzeVoiceText = async (spokenText: string) => {
  console.log("🗣️ Voice AI Started...");
  try {
    const model = genAI.getGenerativeModel({ model: "gemini-flash-latest" });
    const prompt = `
      You are a Smart Fridge Assistant named JARVIS. The user just spoke this sentence: "${spokenText}"
      
      You have TWO possible tasks based on what the user said:
      
      CASE 1: User is telling you to ADD items to the fridge (e.g., "2 kilo aalu add kar do").
      -> Extract items into the "items" array AND estimate their market PRICE in INR.
      -> Set "spokenResponse" confirming what you added in friendly Hinglish (e.g., "Haan bhai, maine aalu add kar diye hain").

      CASE 2: User is asking a GENERAL QUESTION or chatting (e.g., "Mausam kaisa hai?", "Biryani kaise banau?", "Tum kon ho?").
      -> Leave the "items" array COMPLETELY EMPTY [].
      -> Set "spokenResponse" to directly answer their question in a conversational Hinglish tone.

      Return ONLY a valid JSON object like this:
      {
        "spokenResponse": "Your conversational reply or answer in Hinglish",
        "items": [ 
          {
            "name": "Item Name",
            "category": "Category Name",
            "qty": 1,
            "unit": "kg/L/pcs/packets",
            "price": 40,
            "expiryDate": "YYYY-MM-DD",
            "storageTip": "Keep in the crisper drawer",
            "healthFact": "High in Vitamin C"
          }
        ]
      }
    `;
    const result = await model.generateContent(prompt);
    let responseText = result.response.text();
    
    // 🛡️ JSON Purifier
    const jsonMatch = responseText.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      responseText = jsonMatch[0];
    }
    
    return JSON.parse(responseText);
  } catch (error) {
    console.error("🚨 Voice AI Error:", error);
    throw error;
  }
};

// 👨‍🍳 NAYA AI RECIPE CHEF FUNCTION
export const generateRecipe = async (ingredients: string[]) => {
  console.log("👨‍🍳 AI Chef Started thinking...");
  try {
    const model = genAI.getGenerativeModel({ model: "gemini-flash-latest" });
    const prompt = `
      You are an expert Indian Chef. I have these ingredients in my fridge: ${ingredients.join(", ")}.
      Suggest ONLY ONE delicious, practical, and quick recipe I can make using mostly these items. 
      It's okay if I need basic pantry staples (like salt, oil, basic spices).
      
      Return ONLY a valid JSON object in this format:
      {
        "recipeName": "Name of the dish (e.g., Aloo Matar Sabzi)",
        "prepTime": "Estimated time (e.g., 20 mins)",
        "ingredientsToUse": ["Item 1", "Item 2"],
        "extraPantryItems": ["Salt", "Oil", "Jeera"],
        "steps": ["Step 1 description...", "Step 2 description...", "Step 3 description..."]
      }
    `;
    const result = await model.generateContent(prompt);
    let responseText = result.response.text();
    
    // 🛡️ JSON Purifier
    const jsonMatch = responseText.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      responseText = jsonMatch[0];
    }
    
    return JSON.parse(responseText);
  } catch (error) {
    console.error("🚨 AI Chef Error:", error);
    throw error;
  }
};