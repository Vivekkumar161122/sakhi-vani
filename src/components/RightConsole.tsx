'use client';

import { useState } from 'react';

export interface DashboardData {
  marketplace: {
    listings: Array<{
      id: number;
      title: string;
      category: string;
      price_inr: number;
      stock: number;
      unit: string;
    }>;
    orders: Array<{
      id: number;
      listing_title: string;
      quantity: number;
      total_inr: number;
      buyer_name: string;
      created_at: string;
    }>;
    earnings_total: number;
  };
  wellness: {
    checkins: Array<{
      id: number;
      mood_score: number;
      stress_score: number;
      notes: string;
      created_at: string;
    }>;
    slots: Array<{
      id: number;
      counselor_name: string;
      available_at: string;
      is_booked: number;
    }>;
    bookings: Array<{
      id: number;
      slot_id: number;
      user_name: string;
      created_at: string;
    }>;
  };
  safety: {
    alerts: Array<{
      id: number;
      trigger_phrase: string;
      cover_response: string;
      incident_hash: string;
      dispatched_to: string;
      status: string;
      created_at: string;
    }>;
  };
  stories: Array<{
    id: number;
    story_type: string;
    curated_text: string;
    language: string;
    created_at: string;
  }>;
  ts: string;
  storage_mode?: 'turso' | 'local-json';
  gemini_configured?: boolean;
}

interface RightConsoleProps {
  data: DashboardData | null;
}

type TabKey = 'all' | 'marketplace' | 'wellness' | 'safety' | 'stories';

function timeAgo(isoStr: string): string {
  const diff = Date.now() - new Date(isoStr).getTime();
  if (Number.isNaN(diff) || diff < 60000) return 'just now';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  return `${Math.floor(diff / 3600000)}h ago`;
}

export default function RightConsole({ data }: RightConsoleProps) {
  const [activeTab, setActiveTab] = useState<TabKey>('all');

  if (!data) {
    return (
      <div className="col-stack">
        <div className="glass-panel" style={{ padding: 40, textAlign: 'center' }}>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            Connecting to Live Operational Ledger…
          </p>
        </div>
      </div>
    );
  }

  const { marketplace, wellness, safety, stories } = data;
  const isVisible = (t: TabKey) => activeTab === 'all' || activeTab === t;

  return (
    <div className="col-stack">
      {/* Real-Time Impact & Financial KPIs */}
      <div className="metrics-row">
        <div className="stat-card">
          <div className="stat-card-label">Seller Earnings</div>
          <div className="stat-card-value emerald">₹{marketplace.earnings_total.toFixed(0)}</div>
          <div className="stat-card-sub">After 7% platform take-rate · {marketplace.orders.length} orders</div>
        </div>

        <div className="stat-card">
          <div className="stat-card-label">Active Offerings</div>
          <div className="stat-card-value saffron">{marketplace.listings.length}</div>
          <div className="stat-card-sub">{wellness.bookings.length} counselor sessions booked</div>
        </div>

        <div className="stat-card">
          <div className="stat-card-label">NGO-181 Safety Sentinel</div>
          <div className={`stat-card-value ${safety.alerts.length > 0 ? 'rose' : ''}`}>
            {safety.alerts.length}
          </div>
          <div className="stat-card-sub">
            {safety.alerts.length > 0 ? 'Silent incident dispatched' : 'Covert sentinel active'}
          </div>
        </div>
      </div>

      {/* Segmented Filter Pills */}
      <div className="tab-pills">
        {(
          [
            ['all', 'All Modules'],
            ['marketplace', 'Marketplace & Stock'],
            ['wellness', 'Wellness Desk'],
            ['safety', 'Safety (NGO-181)'],
            ['stories', 'Chai & Skill Circle'],
          ] as Array<[TabKey, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            className={`tab-pill ${activeTab === key ? 'active' : ''}`}
            onClick={() => setActiveTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Marketplace Catalog & Inventory */}
      {isVisible('marketplace') && (
        <div className="glass-panel" style={{ padding: 20 }}>
          <div className="studio-header">
            <div>
              <h3 style={{ fontSize: '0.94rem', fontWeight: 700, color: '#fff' }}>
                Catalog &amp; Inventory Ledger
              </h3>
              <p className="studio-sub">Mutated via voice intent (upsert_listing, search_and_book)</p>
            </div>
            <span className="badge-pill active">{marketplace.listings.length} items live</span>
          </div>

          <table className="studio-table">
            <thead>
              <tr>
                <th>Product / Service</th>
                <th>Category</th>
                <th>Price / Unit</th>
                <th>Live Stock</th>
              </tr>
            </thead>
            <tbody>
              {marketplace.listings.map((item) => (
                <tr key={item.id}>
                  <td style={{ fontWeight: 600 }}>{item.title}</td>
                  <td>
                    <span className={`category-chip ${item.category}`}>{item.category}</span>
                  </td>
                  <td>
                    ₹{item.price_inr} / {item.unit}
                  </td>
                  <td style={{ fontWeight: 700, color: item.stock < 5 ? '#f59e0b' : '#34d399' }}>
                    {item.stock} {item.unit}s
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {marketplace.orders.length > 0 && (
            <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border-subtle)' }}>
              <h4 style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: 10 }}>
                Recent Order Ledger
              </h4>
              <table className="studio-table">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th>Buyer</th>
                    <th>Quantity</th>
                    <th>Total</th>
                    <th>Timestamp</th>
                  </tr>
                </thead>
                <tbody>
                  {marketplace.orders.slice(0, 5).map((ord) => (
                    <tr key={ord.id}>
                      <td>{ord.listing_title}</td>
                      <td>{ord.buyer_name}</td>
                      <td>{ord.quantity}</td>
                      <td style={{ fontWeight: 700, color: '#34d399' }}>₹{ord.total_inr}</td>
                      <td style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>
                        {timeAgo(ord.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Wellness & Peer Counselor Desk */}
      {isVisible('wellness') && (
        <div className="glass-panel" style={{ padding: 20 }}>
          <div className="studio-header">
            <div>
              <h3 style={{ fontSize: '0.94rem', fontWeight: 700, color: '#fff' }}>
                Peer Wellness &amp; Counselor Slots
              </h3>
              <p className="studio-sub">Private mood logging &amp; verified human counselor bookings</p>
            </div>
          </div>

          {wellness.checkins.length > 0 && (
            <div style={{ marginBottom: 16 }}>
              {wellness.checkins.slice(0, 3).map((ch) => (
                <div
                  key={ch.id}
                  style={{
                    background: 'rgba(255,255,255,0.03)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 10,
                    padding: '10px 14px',
                    marginBottom: 8,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem' }}>
                    <span>
                      Mood Score: <strong>{ch.mood_score}/5</strong> · Stress:{' '}
                      <strong>{ch.stress_score}/5</strong>
                    </span>
                    <span style={{ color: 'var(--text-muted)' }}>{timeAgo(ch.created_at)}</span>
                  </div>
                  <div
                    style={{
                      height: 6,
                      borderRadius: 999,
                      background: 'rgba(255,255,255,0.1)',
                      overflow: 'hidden',
                      marginTop: 6,
                    }}
                  >
                    <div
                      style={{
                        height: '100%',
                        width: `${(ch.mood_score / 5) * 100}%`,
                        background: 'linear-gradient(90deg, #f59e0b, #10b981)',
                      }}
                    />
                  </div>
                  {ch.notes && (
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                      &ldquo;{ch.notes}&rdquo;
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <table className="studio-table">
            <thead>
              <tr>
                <th>Counselor</th>
                <th>Available Slot</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {wellness.slots.map((s) => (
                <tr key={s.id}>
                  <td style={{ fontWeight: 600 }}>{s.counselor_name}</td>
                  <td style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    {new Date(s.available_at).toLocaleString('en-IN', {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </td>
                  <td>
                    <span className={`category-chip ${s.is_booked ? 'booked' : 'free'}`}>
                      {s.is_booked ? 'Booked' : 'Available'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Covert Safety Escalation Monitor */}
      {isVisible('safety') && (
        <div className="glass-panel" style={{ padding: 20, borderColor: 'rgba(239, 68, 68, 0.3)' }}>
          <div className="studio-header">
            <div>
              <h3 style={{ fontSize: '0.94rem', fontWeight: 700, color: '#f87171' }}>
                🚨 Covert Safety Sentinel (NGO-181 Relay)
              </h3>
              <p className="studio-sub">Dual-track routing: Silent incident log + Routine spoken business reply</p>
            </div>
            <span className="badge-pill warning">Encrypted Dispatch</span>
          </div>

          {safety.alerts.length === 0 ? (
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
              No emergency incidents logged. When a user speaks a pre-configured cover phrase (e.g., an urgent pickle dispatch), an encrypted alert is silently routed to NGO-181 while the voice agent speaks a routine order confirmation aloud.
            </p>
          ) : (
            safety.alerts.map((al) => (
              <div key={al.id} className="safety-alert-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                  <span>Dispatched → {al.dispatched_to}</span>
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    {timeAgo(al.created_at)}
                  </span>
                </div>
                <div className="safety-hash-code" style={{ marginTop: 4 }}>
                  SHA-256 Incident Hash: {al.incident_hash}
                </div>
                <div style={{ marginTop: 5, fontSize: '0.78rem' }}>
                  <strong>Spoken Cover Audio:</strong> &ldquo;{al.cover_response}&rdquo;
                </div>
                <div style={{ marginTop: 2, fontSize: '0.74rem', color: '#f87171' }}>
                  <strong>Detected Trigger Phrase:</strong> &ldquo;{al.trigger_phrase}&rdquo;
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Chai & Skill Circle */}
      {isVisible('stories') && (
        <div className="glass-panel" style={{ padding: 20 }}>
          <div className="studio-header">
            <div>
              <h3 style={{ fontSize: '0.94rem', fontWeight: 700, color: '#fff' }}>
                ☕ Chai &amp; Skill Circle
              </h3>
              <p className="studio-sub">Spoken recipes &amp; life skills with automated PII anonymization</p>
            </div>
          </div>

          {stories.length === 0 ? (
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              No stories published yet. Speak a 15-second recipe or story to publish a community card.
            </p>
          ) : (
            stories.map((st) => (
              <div key={st.id} className="story-card-box">
                <div style={{ fontWeight: 700, color: '#fbbf24', marginBottom: 4, textTransform: 'capitalize' }}>
                  {st.story_type === 'recipe' ? '🍛 Recipe Card' : '💡 Life Skill'}
                </div>
                <div style={{ color: '#e2e8f0', lineHeight: 1.45 }}>{st.curated_text}</div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: 6 }}>
                  Language: {st.language.toUpperCase()} · Published {timeAgo(st.created_at)}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
