import { GoogleGenAI } from "@google/genai";

const ALLOWED_MODELS = new Set(["gemini-4-hydrogen", "gemini-3.5-flash-lite"]);
const FIREBASE_WEB_API_KEY = process.env.FIREBASE_WEB_API_KEY || "";

// Simple in-memory per-instance rate limiter (10 requests / minute per user)
const rateMap = new Map();
function isRateLimited(uid) {
    const now = Date.now();
    const windowMs = 60_000;
    const timestamps = (rateMap.get(uid) || []).filter(t => now - t < windowMs);
    if (timestamps.length >= 10) {
        rateMap.set(uid, timestamps);
        return true;
    }
    timestamps.push(now);
    rateMap.set(uid, timestamps);
    return false;
}

async function verifyFirebaseToken(idToken) {
    if (!FIREBASE_WEB_API_KEY) {
        throw new Error("Server misconfigured: FIREBASE_WEB_API_KEY is missing.");
    }
    const resp = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_WEB_API_KEY)}`,
        {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ idToken })
        }
    );
    if (!resp.ok) return null;
    const data = await resp.json();
    return data?.users?.[0]?.localId || null;
}

export default async function handler(req, res) {
    if (req.method !== "POST") {
        return res.status(405).json({ error: "Method not allowed" });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        return res.status(500).json({ error: "Server misconfigured: GEMINI_API_KEY is missing." });
    }

    const authHeader = req.headers.authorization || "";
    const idToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!idToken) {
        return res.status(401).json({ error: "Authentication required." });
    }

    try {
        const uid = await verifyFirebaseToken(idToken);
        if (!uid) {
            return res.status(401).json({ error: "Invalid or expired session token." });
        }

        if (isRateLimited(uid)) {
            return res.status(429).json({ error: "Too many requests. Please wait a minute and try again." });
        }

        const { model, input, system_instruction, previous_interaction_id, response_format } = req.body || {};
        if (!input || typeof input !== "string" || input.length > 12000) {
            return res.status(400).json({ error: "Invalid prompt input." });
        }

        const safeModel = ALLOWED_MODELS.has(model) ? model : "gemini-4-hydrogen";
        const client = new GoogleGenAI({ apiKey });

        const params = {
            model: safeModel,
            input
        };
        if (typeof system_instruction === "string" && system_instruction.length <= 8000) {
            params.system_instruction = system_instruction;
        }
        if (typeof previous_interaction_id === "string" && previous_interaction_id) {
            params.previous_interaction_id = previous_interaction_id;
        }
        if (response_format && typeof response_format === "object") {
            params.response_format = response_format;
        }

        const interaction = await client.interactions.create(params);
        return res.status(200).json({
            id: interaction.id || null,
            output_text: interaction.output_text || ""
        });
    } catch (err) {
        const msg = err?.message || "Gemini request failed.";
        const status = msg.includes("429") ? 429 : msg.includes("503") ? 503 : 500;
        return res.status(status).json({ error: msg });
    }
}
