import { GoogleGenerativeAI } from "@google/generative-ai";

// ⚠️ SECURITY WARNING: Production me API Key ko .env file me rakho (process.env.NEXT_PUBLIC_GEMINI_API_KEY)
const genAI = new GoogleGenerativeAI("AIzaSyBmfjVDDDDhc77JuMaYa2qgapqBBgTBP7U");

// 🛠️ UTILITY: Ye function AI ke response se sirf JSON nikalega (Clean karega)
const cleanAndParseJSON = (text: string) => {
  try {
    // Markdown code blocks hatana (```json ... ```)
    const cleanedText = text.replace(/```json|```/g, "").trim();
    // Start aur End braces dhundna
    const jsonStartIndex = cleanedText.indexOf("{");
    const jsonEndIndex = cleanedText.lastIndexOf("}");
    
    if (jsonStartIndex !== -1 && jsonEndIndex !== -1) {
      return JSON.parse(cleanedText.substring(jsonStartIndex, jsonEndIndex + 1));
    }
    return JSON.parse(cleanedText);
  } catch (error) {
    console.error("JSON Parsing Failed. Raw Text:", text);
    throw new Error("AI response was not valid JSON.");
  }
};

// 📸 1. IMAGE ANALYSIS (High Accuracy & Pricing)
export const analyzeImage = async (base64String: string) => {
  console.log("🧠 AI Engine: Analyzing Image with Indian Market Context...");
  
  try {
    const model = genAI.getGenerativeModel({ model: "gemini-flash-latest" });
    const today = new Date().toISOString().split('T')[0]; // Aaj ki date bhejna zaroori hai

    const prompt = `
      You are an expert Indian Home Manager AI. Analyze this fridge image or grocery receipt strictly.
      
      CONTEXT:
      - Current Date: ${today} (Calculate expiry based on this).
      - Location: India (Use INR pricing).
      
      INSTRUCTIONS:
      1. Identify items even in transparent bags (guess based on color/shape).
      2. Identify containers (e.g., "Leftover Dal", "Batter").
      3. ESTIMATE PRICE: specific to Indian local market rates (e.g., Milk ₹30-60/L).
      4. SHELF LIFE: Be realistic. Milk expires in 2 days, Vegetables in 5-7 days.
      
      OUTPUT FORMAT (Strict JSON Only, No chat):
      {
        "items": [
          {
            "name": "Item Name",
            "category": "Dairy | Vegetables | Fruits | Beverages | Meat | Leftovers | Pantry | Snacks",
            "qty": number,
            "unit": "kg | L | packets | pcs | container",
            "price": number (in INR),
            "expiryDate": "YYYY-MM-DD",
            "storageTip": "Short tip in English",
            "healthFact": "Short fact"
          }
        ]
      }
    `;

    // Base64 fix
    const base64Data = base64String.includes(",") ? base64String.split(",")[1] : base64String;

    const result = await model.generateContent([
      prompt,
      {
        inlineData: {
          data: base64Data,
          mimeType: "image/jpeg",
        },
      },
    ]);

    return cleanAndParseJSON(result.response.text());

  } catch (error) {
    console.error("🚨 Image Analysis Failed:", error);
    return { items: [] }; // Crash rokne ke liye empty array return karo
  }
};

// 🎙️ 2. VOICE COMMANDS (Smart Jarvis - Add vs Chat)
export const analyzeVoiceText = async (spokenText: string) => {
  console.log("🗣️ Jarvis Listening:", spokenText);
  
  try {
    const model = genAI.getGenerativeModel({ model: "gemini-flash-latest" });
    const today = new Date().toISOString().split('T')[0];

    const prompt = `
      You are JARVIS, a smart Indian Fridge Assistant. 
      User said: "${spokenText}"
      
      Your logic is split into two modes:
      
      MODE A: ADDING ITEMS (User says "Add milk", "Ek kilo pyaaz likho")
      - Extract item details.
      - Estimate price in INR.
      - Calculate expiry from today (${today}).
      - spokenResponse: Confirm adding in Hinglish (e.g., "Done bhai, list me daal diya").
      
      MODE B: GENERAL CHAT (User says "Recipe batao", "Hi", "Mausam kaisa hai")
      - "items" array must be EMPTY [].
      - spokenResponse: Reply smartly and briefly in Hinglish.
      
      OUTPUT JSON:
      {
        "mode": "ADD" or "CHAT",
        "spokenResponse": "String",
        "items": [
          { 
            "name": "Item Name", 
            "category": "Category", 
            "qty": number, 
            "unit": "unit", 
            "price": number, 
            "expiryDate": "YYYY-MM-DD" 
          }
        ]
      }
    `;

    const result = await model.generateContent(prompt);
    return cleanAndParseJSON(result.response.text());

  } catch (error) {
    console.error("🚨 Voice AI Error:", error);
    return { spokenResponse: "Sorry bhai, samajh nahi aaya.", items: [] };
  }
};

// 👨‍🍳 3. RECIPE GENERATION (Indian Home Style)
export const generateRecipe = async (ingredients: string[]) => {
  console.log("👨‍🍳 Chef is cooking up ideas...");
  
  if (ingredients.length === 0) return null;

  try {
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
    
    const prompt = `
      You are an expert Indian Chef (Sanjeev Kapoor style).
      I have these ingredients: ${ingredients.join(", ")}.
      
      Suggest ONE practical "Ghar ka Khana" (Home-style) recipe.
      Do not suggest exotic dishes if ingredients are basic.
      
      OUTPUT JSON:
      {
        "recipeName": "Dish Name",
        "prepTime": "XX mins",
        "ingredientsToUse": ["List from my fridge"],
        "extraPantryItems": ["Salt", "Oil", "Spices needed"],
        "steps": ["Step 1", "Step 2", "Step 3"]
      }
    `;

    const result = await model.generateContent(prompt);
    return cleanAndParseJSON(result.response.text());

  } catch (error) {
    console.error("🚨 Chef Error:", error);
    return null;
  }
};