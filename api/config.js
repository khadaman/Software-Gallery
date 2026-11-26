export default function handler(req, res) {
    if (req.method !== "GET") {
        return res.status(405).json({ error: "Method not allowed" });
    }

    res.status(200).json({
        apiKey: process.env.FIREBASE_WEB_API_KEY || "",
        authDomain: "://firebaseapp.com",
        projectId: "student-dashboard-b13ed",
        storageBucket: "student-dashboard-b13ed.firebasestorage.app",
        messagingSenderId: "177704854489",
        appId: "1:177704854489:web:665f287ee8bf056031efc8"
    });
}
