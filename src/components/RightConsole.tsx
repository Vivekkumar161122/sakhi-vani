'use client';

import { useState } from 'react';
import type { DashboardData } from '@/lib/clientStore';

interface RightConsoleProps {
  data: DashboardData | null;
  onQuickListing: (input: {
    title: string;
    category: 'food' | 'craft' | 'service';
    price_inr: number;
    unit: string;
    stock: number;
  }) => Promise<void>;
  onQuickOrder: (listingId: number) => Promise<void>;
  onQuickRestock: (listingId: number, delta: number) => Promise<void>;
  onQuickWellness: (mood: number, stress: number) => Promise<void>;
  onBookSlot: (slotId: number) => Promise<void>;
  onUpdateSafetyStatus: (id: number, status: 'acknowledged' | 'resolved') => Promise<void>;
}

type TabKey = 'all' | 'marketplace' | 'wellness' | 'safety' | 'stories';

function timeAgo(isoStr: string): string {
  const diff = Date.now() - new Date(isoStr).getTime();
  if (Number.isNaN(diff) || diff < 60000) return 'just now';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  return `${Math.floor(diff / 3600000)}h ago`;
}

export default function RightConsole({
  data,
  onQuickListing,
  onQuickOrder,
  onQuickRestock,
  onQuickWellness,
  onBookSlot,
  onUpdateSafetyStatus,
}: RightConsoleProps) {
  const [activeTab, setActiveTab] = useState<TabKey>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<'food' | 'craft' | 'service'>('food');
  const [newPrice, setNewPrice] = useState('150');
  const [newUnit, setNewUnit] = useState('dabba');
  const [newStock, setNewStock] = useState('6');
  const [moodPick, setMoodPick] = useState(3);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  if (!data) {
    return (
      <div className="col-stack">
        <div className="glass-panel" style={{ padding: 40, textAlign: 'center' }}>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            Initializing Zero-Dependency Ledger…
          </p>
        </div>
      </div>
    );
  }

  const { marketplace, wellness, safety, stories } = data;
  const totalStock = marketplace.listings.reduce((acc, l) => acc + l.stock, 0);
  const isVisible = (t: TabKey) => activeTab === 'all' || activeTab === t;

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setBusyAction('add-listing');
    try {
      await onQuickListing({
        title: newTitle.trim(),
        category: newCategory,
        price_inr: Number(newPrice) || 100,
        unit: newUnit.trim() || 'piece',
        stock: Number(newStock) || 1,
      });
      setNewTitle('');
      setShowAddForm(false);
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyStory = async (id: number, text: string) => {
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="col-stack">
      {/* 4 Live KPI Cards */}
      <div className="metrics-row">
        <div className="stat-card">
          <div className="stat-card-label">Net Seller Earnings</div>
          <div className="stat-card-value emerald">₹{marketplace.earnings_total.toFixed(0)}</div>
          <div className="stat-card-sub">93% payout · {marketplace.orders.length} orders</div>
        </div>

        <div className="stat-card">
          <div className="stat-card-label">Live Inventory</div>
          <div className="stat-card-value saffron">{totalStock}</div>
          <div className="stat-card-sub">{marketplace.listings.length} active offerings</div>
        </div>

        <div className="stat-card">
          <div className="stat-card-label">Wellness Desk</div>
          <div className="stat-card-value violet">{wellness.bookings.length}</div>
          <div className="stat-card-sub">{wellness.checkins.length} check-ins logged</div>
        </div>

        <div className="stat-card">
          <div className="stat-card-label">NGO-181 Sentinel</div>
          <div className={`stat-card-value ${safety.alerts.length > 0 ? 'rose' : ''}`}>
            {safety.alerts.length}
          </div>
          <div className="stat-card-sub">
            {safety.alerts.length > 0 ? 'Covert alert active' : 'Silent monitor armed'}
          </div>
        </div>
      </div>

      {/* Accessible Tablist */}
      <div role="tablist" aria-label="Operations Modules" className="tablist-row">
        {(
          [
            ['all', 'Overview'],
            ['marketplace', 'Marketplace & Orders'],
            ['wellness', 'Wellness & Counselors'],
            ['safety', 'Safety (NGO-181)'],
            ['stories', 'Chai & Skill Circle'],
          ] as Array<[TabKey, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={`tab-${key}`}
            aria-selected={activeTab === key}
            className="tab-item"
            onClick={() => setActiveTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Marketplace & Interactive Catalog */}
      {isVisible('marketplace') && (
        <section
          className="glass-panel"
          style={{ padding: 18 }}
          aria-label="Marketplace and Inventory"
        >
          <div className="studio-header">
            <div>
              <h3 style={{ fontSize: '0.94rem', fontWeight: 700, color: '#fff' }}>
                Marketplace &amp; Inventory Ledger
              </h3>
              <p className="studio-sub">
                Live voice or click mutations · Instant stock &amp; 7% fee calculation
              </p>
            </div>
            <button
              type="button"
              className="btn-ghost-sm"
              onClick={() => setShowAddForm((v) => !v)}
            >
              {showAddForm ? 'Cancel' : '+ Add Offering'}
            </button>
          </div>

          {showAddForm && (
            <form className="inline-form-grid" onSubmit={handleAddSubmit}>
              <input
                className="mini-input"
                type="text"
                placeholder="Item title (e.g. Besan Laddu)"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                required
              />
              <select
                className="mini-input"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as 'food' | 'craft' | 'service')}
              >
                <option value="food">Food</option>
                <option value="craft">Craft</option>
                <option value="service">Service</option>
              </select>
              <input
                className="mini-input"
                type="number"
                min="1"
                placeholder="₹ Price"
                value={newPrice}
                onChange={(e) => setNewPrice(e.target.value)}
                required
              />
              <input
                className="mini-input"
                type="text"
                placeholder="Unit"
                value={newUnit}
                onChange={(e) => setNewUnit(e.target.value)}
                required
              />
              <input
                className="mini-input"
                type="number"
                min="0"
                placeholder="Stock"
                value={newStock}
                onChange={(e) => setNewStock(e.target.value)}
                required
              />
              <button
                type="submit"
                className="input-send-btn"
                disabled={busyAction === 'add-listing'}
              >
                Save
              </button>
            </form>
          )}

          <div className="table-scroll">
            <table className="studio-table">
              <thead>
                <tr>
                  <th>Offering</th>
                  <th>Category</th>
                  <th>Price</th>
                  <th>Stock</th>
                  <th>Quick Actions</th>
                </tr>
              </thead>
              <tbody>
                {marketplace.listings.map((item) => (
                  <tr key={item.id}>
                    <td style={{ fontWeight: 600, color: '#fff' }}>{item.title}</td>
                    <td>
                      <span className={`category-chip ${item.category}`}>{item.category}</span>
                    </td>
                    <td>
                      ₹{item.price_inr}/{item.unit}
                    </td>
                    <td style={{ fontWeight: 700, color: item.stock <= 2 ? '#fbbf24' : '#34d399' }}>
                      {item.stock} {item.unit}s
                    </td>
                    <td>
                      <div className="action-row-btns">
                        <button
                          type="button"
                          className="btn-ghost-sm"
                          disabled={item.stock < 1 || busyAction === `order-${item.id}`}
                          onClick={async () => {
                            setBusyAction(`order-${item.id}`);
                            try {
                              await onQuickOrder(item.id);
                            } finally {
                              setBusyAction(null);
                            }
                          }}
                        >
                          +1 Order
                        </button>
                        <button
                          type="button"
                          className="btn-ghost-sm"
                          disabled={busyAction === `restock-${item.id}`}
                          onClick={async () => {
                            setBusyAction(`restock-${item.id}`);
                            try {
                              await onQuickRestock(item.id, 5);
                            } finally {
                              setBusyAction(null);
                            }
                          }}
                        >
                          +5 Stock
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {marketplace.orders.length > 0 && (
            <div style={{ marginTop: 16, paddingTop: 12, borderTop: '1px solid var(--border-subtle)' }}>
              <h4 style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: 8 }}>
                Recent Orders
              </h4>
              <div className="table-scroll">
                <table className="studio-table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Buyer</th>
                      <th>Qty</th>
                      <th>Gross</th>
                      <th>When</th>
                    </tr>
                  </thead>
                  <tbody>
                    {marketplace.orders.slice(0, 5).map((ord) => (
                      <tr key={ord.id}>
                        <td style={{ color: '#fff' }}>{ord.listing_title}</td>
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
            </div>
          )}
        </section>
      )}

      {/* Wellness & Peer Counselor Desk */}
      {isVisible('wellness') && (
        <section className="glass-panel" style={{ padding: 18 }} aria-label="Peer Wellness">
          <div className="studio-header">
            <div>
              <h3 style={{ fontSize: '0.94rem', fontWeight: 700, color: '#fff' }}>
                Peer Wellness &amp; Counselor Desk
              </h3>
              <p className="studio-sub">
                Private mood check-ins &amp; confidential Didi/Akka sessions
              </p>
            </div>
            <div className="action-row-btns" style={{ alignItems: 'center' }}>
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Mood:</span>
              {[1, 2, 3, 4, 5].map((score) => (
                <button
                  key={score}
                  type="button"
                  className="btn-ghost-sm"
                  style={
                    moodPick === score
                      ? { background: 'var(--accent-violet)', color: '#fff', borderColor: 'transparent' }
                      : undefined
                  }
                  onClick={() => setMoodPick(score)}
                >
                  {score}
                </button>
              ))}
              <button
                type="button"
                className="btn-ghost-sm"
                disabled={busyAction === 'quick-wellness'}
                onClick={async () => {
                  setBusyAction('quick-wellness');
                  try {
                    await onQuickWellness(moodPick, 6 - moodPick);
                  } finally {
                    setBusyAction(null);
                  }
                }}
              >
                Log Check-In
              </button>
            </div>
          </div>

          {wellness.checkins.length > 0 && (
            <div style={{ marginBottom: 14 }}>
              {wellness.checkins.slice(0, 3).map((ch) => (
                <div
                  key={ch.id}
                  style={{
                    background: 'rgba(255,255,255,0.035)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 10,
                    padding: '10px 12px',
                    marginBottom: 8,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem' }}>
                    <span>
                      Mood <strong>{ch.mood_score}/5</strong> · Stress <strong>{ch.stress_score}/5</strong>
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

          <div className="table-scroll">
            <table className="studio-table">
              <thead>
                <tr>
                  <th>Peer Counselor</th>
                  <th>Slot Time</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {wellness.slots.map((s) => (
                  <tr key={s.id}>
                    <td style={{ fontWeight: 600, color: '#fff' }}>{s.counselor_name}</td>
                    <td style={{ fontSize: '0.76rem' }}>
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
                    <td>
                      <button
                        type="button"
                        className="btn-ghost-sm"
                        disabled={s.is_booked === 1 || busyAction === `slot-${s.id}`}
                        onClick={async () => {
                          setBusyAction(`slot-${s.id}`);
                          try {
                            await onBookSlot(s.id);
                          } finally {
                            setBusyAction(null);
                          }
                        }}
                      >
                        {s.is_booked ? 'Reserved' : 'Book Free'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Covert Safety Sentinel */}
      {isVisible('safety') && (
        <section
          className="glass-panel"
          style={{ padding: 18, borderColor: 'rgba(244, 63, 94, 0.32)' }}
          aria-label="Covert Safety Dispatch Monitor"
        >
          <div className="studio-header">
            <div>
              <h3 style={{ fontSize: '0.94rem', fontWeight: 700, color: '#fda4af' }}>
                🚨 Covert Safety Sentinel (NGO-181 Relay)
              </h3>
              <p className="studio-sub">
                Dual-track escalation: Silent SHA-256 alert + calm spoken business cover
              </p>
            </div>
            <span className={`badge-pill ${safety.alerts.length > 0 ? 'danger' : 'active'}`}>
              {safety.alerts.length > 0 ? `${safety.alerts.length} Dispatched` : 'Armed'}
            </span>
          </div>

          {safety.alerts.length === 0 ? (
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
              No incidents triggered. Speaking a household cover phrase (e.g., an urgent mirchi achar order) silently dispatches an encrypted alert here while SakhiVani speaks a normal order confirmation aloud.
            </p>
          ) : (
            safety.alerts.map((al) => (
              <div key={al.id} className="safety-alert-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontWeight: 700, color: '#fff' }}>
                    Dispatched → {al.dispatched_to}
                  </span>
                  <div className="action-row-btns" style={{ alignItems: 'center' }}>
                    <span className={`category-chip ${al.status}`}>{al.status}</span>
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      {timeAgo(al.created_at)}
                    </span>
                  </div>
                </div>
                <div className="safety-hash-code" style={{ marginTop: 4 }}>
                  SHA-256 Ref: {al.incident_hash}
                </div>
                <div style={{ marginTop: 5, fontSize: '0.78rem', color: '#e2e8f0' }}>
                  <strong>Spoken Cover Audio:</strong> &ldquo;{al.cover_response}&rdquo;
                </div>
                <div style={{ marginTop: 3, fontSize: '0.74rem', color: '#fda4af' }}>
                  <strong>Detected Trigger:</strong> &ldquo;{al.trigger_phrase}&rdquo;
                </div>
                {al.status !== 'resolved' && (
                  <div className="action-row-btns" style={{ marginTop: 8 }}>
                    {al.status === 'pending' && (
                      <button
                        type="button"
                        className="btn-ghost-sm"
                        onClick={() => onUpdateSafetyStatus(al.id, 'acknowledged')}
                      >
                        Acknowledge Dispatch
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn-ghost-sm"
                      onClick={() => onUpdateSafetyStatus(al.id, 'resolved')}
                    >
                      Mark Safe / Resolved
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </section>
      )}

      {/* Chai & Skill Circle */}
      {isVisible('stories') && (
        <section className="glass-panel" style={{ padding: 18 }} aria-label="Chai and Skill Circle">
          <div className="studio-header">
            <div>
              <h3 style={{ fontSize: '0.94rem', fontWeight: 700, color: '#fff' }}>
                ☕ Chai &amp; Skill Circle
              </h3>
              <p className="studio-sub">
                Community voice recipes &amp; advice with automatic PII redaction
              </p>
            </div>
          </div>

          {stories.length === 0 ? (
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              No community cards yet. Share a 15-second recipe or advice by voice to publish one.
            </p>
          ) : (
            stories.map((st) => (
              <div key={st.id} className="story-card-box">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <span style={{ fontWeight: 700, color: '#fbbf24', textTransform: 'capitalize' }}>
                    {st.story_type === 'recipe' ? '🍛 Recipe Card' : '💡 Life Skill'}
                  </span>
                  <button
                    type="button"
                    className="btn-ghost-sm"
                    onClick={() => handleCopyStory(st.id, st.curated_text)}
                  >
                    {copiedId === st.id ? '✓ Copied' : 'Share Card'}
                  </button>
                </div>
                <div style={{ color: '#f1f5f9', lineHeight: 1.48 }}>{st.curated_text}</div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: 6 }}>
                  PII Protected · {st.language.toUpperCase()} · {timeAgo(st.created_at)}
                </div>
              </div>
            ))
          )}
        </section>
      )}
    </div>
  );
}
