import { db } from "./firebase";
import { collection, addDoc, query, where, orderBy, getDocs, updateDoc, doc, serverTimestamp, setDoc } from "firebase/firestore";

export interface ChatSession {
  id: string;
  userId: string;
  type: string;
  title: string;
  messages: any[];
  extraData?: any; // For example: generatedScript in speech module
  createdAt: any;
  updatedAt: any;
}

export const saveChatSession = async (
  userId: string,
  type: string,
  sessionId: string | null,
  title: string,
  messages: any[],
  extraData: any = {}
): Promise<string> => {
  try {
    if (sessionId) {
      // Update existing session
      const docRef = doc(db, "chat_history", sessionId);
      await updateDoc(docRef, {
        title,
        messages,
        extraData,
        updatedAt: serverTimestamp(),
      });
      return sessionId;
    } else {
      // Create new session
      const newDocRef = doc(collection(db, "chat_history"));
      await setDoc(newDocRef, {
        userId,
        type,
        title,
        messages,
        extraData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return newDocRef.id;
    }
  } catch (error) {
    console.error("Error saving chat session:", error);
    throw error;
  }
};

export const getChatHistory = async (userId: string, type: string): Promise<ChatSession[]> => {
  try {
    const q = query(
      collection(db, "chat_history"),
      where("userId", "==", userId),
      where("type", "==", type),
      orderBy("updatedAt", "desc")
    );
    const querySnapshot = await getDocs(q);
    return querySnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    })) as ChatSession[];
  } catch (error) {
    console.error("Error fetching chat history:", error);
    return [];
  }
};
