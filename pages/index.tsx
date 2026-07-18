import { useState } from 'react';

const metrics = [
  { label: 'Total Users', value: '12,847', change: '+12%' },
  { label: 'Active Sessions', value: '1,423', change: '+8%' },
  { label: 'Conversion Rate', value: '3.24%', change: '-0.5%' },
  { label: 'Avg Response Time', value: '245ms', change: '-15%' },
];

export default function Dashboard() {
  const [insight, setInsight] = useState('');

  const generateInsight = async () => {
    setInsight('Analyzing metrics...');
    setTimeout(() => setInsight('User growth is strong (+12%), but conversion rate dipped (-0.5%). Consider A/B testing the checkout flow.'), 1000);
  };

  return (
    <div style={{ padding: '2rem', maxWidth: '900px', margin: '0 auto' }}>
      <h1>Dashboard</h1>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem', marginBottom: '2rem' }}>
        {metrics.map(m => (
          <div key={m.label} style={{ padding: '1.5rem', border: '1px solid #ddd', borderRadius: '8px' }}>
            <div style={{ fontSize: '0.875rem', color: '#666' }}>{m.label}</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 'bold' }}>{m.value} <span style={{ color: m.change.startsWith('+') ? 'green' : 'red', fontSize: '0.875rem' }}>{m.change}</span></div>
          </div>
        ))}
      </div>
      <button onClick={generateInsight} style={{ padding: '0.75rem 1.5rem' }}>Generate AI Insight</button>
      {insight && <div style={{ marginTop: '1rem', padding: '1rem', background: '#f0f7ff', borderRadius: '8px' }}>{insight}</div>}
    </div>
  );
}
