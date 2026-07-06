import React from "react";

export default function Dashboard() {
    return (
        <div style={{ padding: "2rem", fontFamily: "Inter, sans-serif" }}>
            <h1>AI-Powered Dashboard</h1>
            <p>Welcome to your intelligent analytics hub.</p>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
                <div style={{ border: "1px solid #ccc", padding: "1rem", borderRadius: "8px" }}>
                    <h2>Predictive Insights</h2>
                    <p>AI suggests a 15% increase in traffic tomorrow.</p>
                </div>
                <div style={{ border: "1px solid #ccc", padding: "1rem", borderRadius: "8px" }}>
                    <h2>Anomaly Detection</h2>
                    <p>No anomalies detected in the system today.</p>
                </div>
            </div>
        </div>
    );
}
