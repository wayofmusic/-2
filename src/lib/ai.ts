import { GoogleGenAI } from "@google/genai";
import { getDoc, doc } from "firebase/firestore";
import { db } from "./firebase";

export interface AIConfig {
    apiType: 'google' | 'custom';
    customBaseUrl: string;
    customApiKey: string;
    customModel: string;
}

export async function getGlobalAIConfig(): Promise<AIConfig> {
    try {
        const apiDoc = await getDoc(doc(db, 'settings', 'apiConfig'));
        if (apiDoc.exists()) {
            return apiDoc.data() as AIConfig;
        }
    } catch(err) {
        console.warn("Failed to fetch API Config, using defaults");
    }
    return {
        apiType: 'google',
        customBaseUrl: '',
        customApiKey: '',
        customModel: ''
    };
}

export async function createAIClient(config?: AIConfig) {
    if (!config) {
        config = await getGlobalAIConfig();
    }

    if (config.apiType === 'custom') {
        // Use custom endpoint logic here
    }

    return new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
}
