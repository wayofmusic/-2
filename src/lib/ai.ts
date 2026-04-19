import { GoogleGenAI } from "@google/genai";
import { getDoc, doc } from "firebase/firestore";
import { db } from "./firebase";

export interface AIConfig {
    apiType: 'google' | 'custom';
    customBaseUrl: string;
    customApiKey: string;
    customModel: string;
    
    // Paid Tier
    isPaidEnabled: boolean;
    paidBaseUrl: string;
    paidApiKey: string;
    paidModel: string;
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
        customModel: '',
        isPaidEnabled: false,
        paidBaseUrl: '',
        paidApiKey: '',
        paidModel: ''
    };
}

export async function getEffectiveAIConfig(): Promise<{ 
    baseUrl: string; 
    apiKey: string; 
    model: string; 
    isNativeGemini: boolean;
}> {
    const config = await getGlobalAIConfig();
    
    // Paid Tier testing has highest priority if enabled
    if (config.isPaidEnabled && config.paidApiKey) {
        return {
            baseUrl: config.paidBaseUrl || 'https://api.openai.com/v1',
            apiKey: config.paidApiKey,
            model: config.paidModel || 'gpt-4o',
            isNativeGemini: false
        };
    }

    if (config.apiType === 'custom' && config.customApiKey) {
        return {
            baseUrl: config.customBaseUrl || 'https://api.openai.com/v1',
            apiKey: config.customApiKey,
            model: config.customModel || 'gpt-4o',
            isNativeGemini: false
        };
    }

    return {
        baseUrl: '',
        apiKey: process.env.GEMINI_API_KEY || '',
        model: 'gemini-3.1-pro-preview',
        isNativeGemini: true
    };
}
