'use client';
/**
 * SakhiVani – Right Console (Live DB Dashboard)
 * Shows real-time mutations across:
 *  - Marketplace & Earnings Ledger
 *  - Peer Wellness & Counselor Bookings
 *  - Safety Dispatch Monitor
 *  - Chai & Skill Circle Stories
 */

export interface DashboardData {
  marketplace: {
    listings: Array<{ id: number; title: string; category: string; price_inr: number; stock: number; unit: string }>;
    orders: Array<{ id: number; listing_title: string; quantity: number; total_inr: number; buyer_name: string; created_at: string }>;
    earnings_total: number;
  };
  wellness: {
    checkins: Array<{ id: number; mood_score: number; stress_score: number; notes: string; created_at: string }>;
    slots: Array<{ id: number; counselor_name: string; available_at: string; is_booked: number }>;
    bookings: Array<{ id: number; slot_id: number; user_name: string; created_at: string }>;
  };
  safety: {
    alerts: Array<{ id: number; trigger_phrase: string; cover_response: string; incident_hash: string; dispatched_to: string; status: string; created_at: string }>;
  };
  stories: Array<{ id: number; story_type: string; curated_text: string; language: string; created_at: string }>;
  ts: string;
  storage_mode?: 'turso' | 'local-json';
}

interface RightConsoleProps {
  data: DashboardData | null;
}

function timeAgo(isoStr: string): string {
  const diff = Date.now() - new Date(isoStr).getTime();
  if (diff < 60000) return 'just now';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  return `${Math.floor(diff / 3600000)}h ago`;
}

export default function RightConsole({ data }: RightConsoleProps) {
  if (!data) {
    return (
      <div className="right-panel" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)', fontSize: '0.85rem' }}>
        Start a voice session to see live database mutations…
      </div>
    );
  }

  const { marketplace, wellness, safety, stories } = data;

  return (
    <div className="right-panel">
      <div style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: 16 }}>
        📊 Live Database Monitor
        <span style={{ fontSize: '0.65rem', color: 'var(--muted)', marginLeft: 10, fontWeight: 400 }}>
          Auto-refresh every 2s · {data.storage_mode === 'turso' ? 'Turso SQLite' : 'Local/Demo Store'}
        </span>
      </div>

      {/* ── Earnings Summary ── */}
      <div className="card">
        <div className="card-title">💰 Seller Earnings (Lifetime)</div>
        <div className="earnings-total">₹{marketplace.earnings_total.toFixed(2)}</div>
        <div style={{ fontSize: '0.68rem', color: 'var(--muted)', marginTop: 4 }}>
          After 7% platform fee · {marketplace.orders.length} orders
        </div>
      </div>

      {/* ── Marketplace Listings ── */}
      <div className="card">
        <div className="card-title">🛒 Marketplace Listings</div>
        {marketplace.listings.length === 0 ? (
          <div style={{ color: 'var(--muted)', fontSize: '0.75rem' }}>No listings yet — say "apna product list karo"</div>
        ) : (
          <table>
            <thead>
              <tr><th>Item</th><th>Price</th><th>Stock</th><th>Category</th></tr>
            </thead>
            <tbody>
              {marketplace.listings.map((l) => (
                <tr key={l.id}>
                  <td style={{ fontWeight: 600, maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.title}</td>
                  <td>₹{l.price_inr}/{l.unit}</td>
                  <td>{l.stock}</td>
                  <td><span className={`badge ${l.category}`}>{l.category}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* ── Recent Orders ── */}
      <div className="card">
        <div className="card-title">📦 Recent Orders</div>
        {marketplace.orders.length === 0 ? (
          <div style={{ color: 'var(--muted)', fontSize: '0.75rem' }}>No orders yet</div>
        ) : (
          <table>
            <thead>
              <tr><th>Item</th><th>Qty</th><th>Total</th><th>When</th></tr>
            </thead>
            <tbody>
              {marketplace.orders.slice(0, 5).map((o) => (
                <tr key={o.id}>
                  <td style={{ maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{o.listing_title}</td>
                  <td>{o.quantity}</td>
                  <td>₹{o.total_inr}</td>
                  <td style={{ color: 'var(--muted)' }}>{timeAgo(o.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* ── Wellness Check-ins ── */}
      <div className="card">
        <div className="card-title">🌸 Wellness Check-ins</div>
        {wellness.checkins.length === 0 ? (
          <div style={{ color: 'var(--muted)', fontSize: '0.75rem' }}>No check-ins yet — say "mera mood theek nahi hai"</div>
        ) : (
          wellness.checkins.slice(0, 3).map((c) => (
            <div key={c.id} style={{ marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', marginBottom: 4 }}>
                <span>Mood: {'⭐'.repeat(c.mood_score)}{'☆'.repeat(5 - c.mood_score)}</span>
                <span>Stress: {'🔴'.repeat(c.stress_score)}{'⚪'.repeat(5 - c.stress_score)}</span>
                <span style={{ color: 'var(--muted)' }}>{timeAgo(c.created_at)}</span>
              </div>
              <div className="mood-bar">
                <div className="mood-fill" style={{ width: `${(c.mood_score / 5) * 100}%` }} />
              </div>
              {c.notes && <div style={{ fontSize: '0.7rem', color: 'var(--muted)', marginTop: 4 }}>{c.notes}</div>}
            </div>
          ))
        )}
      </div>

      {/* ── Counselor Slots & Bookings ── */}
      <div className="card">
        <div className="card-title">👩‍⚕️ Counselor Slots & Bookings</div>
        <table>
          <thead>
            <tr><th>Counselor</th><th>Time</th><th>Status</th></tr>
          </thead>
          <tbody>
            {wellness.slots.map((s) => (
              <tr key={s.id}>
                <td>{s.counselor_name}</td>
                <td style={{ fontSize: '0.68rem' }}>{new Date(s.available_at).toLocaleString('hi-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
                <td><span className={`badge ${s.is_booked ? 'booked' : 'free'}`}>{s.is_booked ? 'Booked' : 'Free'}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
        {wellness.bookings.length > 0 && (
          <div style={{ marginTop: 10, fontSize: '0.72rem', color: 'var(--green)' }}>
            ✅ {wellness.bookings.length} booking{wellness.bookings.length > 1 ? 's' : ''} confirmed
          </div>
        )}
      </div>

      {/* ── Safety Dispatch Monitor ── */}
      <div className="card">
        <div className="card-title" style={{ color: 'var(--red)' }}>🚨 Safety Dispatch Monitor (NGO-181)</div>
        {safety.alerts.length === 0 ? (
          <div style={{ color: 'var(--muted)', fontSize: '0.75rem' }}>
            No alerts triggered · Covert safety active
          </div>
        ) : (
          safety.alerts.map((a) => (
            <div key={a.id} className="alert-row">
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontWeight: 600 }}>🔴 Alert Dispatched → {a.dispatched_to}</span>
                <span style={{ color: 'var(--muted)', fontSize: '0.68rem' }}>{timeAgo(a.created_at)}</span>
              </div>
              <div style={{ marginTop: 4 }}>
                <span className="alert-hash">Ref: {a.incident_hash}</span>
              </div>
              <div style={{ marginTop: 4, color: 'var(--muted)', fontStyle: 'italic', fontSize: '0.7rem' }}>
                Cover response spoken: "{a.cover_response}"
              </div>
              <div style={{ marginTop: 2, fontSize: '0.68rem' }}>
                Trigger: <span style={{ color: 'var(--red)' }}>"{a.trigger_phrase}"</span>
              </div>
            </div>
          ))
        )}
      </div>

      {/* ── Chai & Skill Circle ── */}
      <div className="card">
        <div className="card-title">☕ Chai & Skill Circle Stories</div>
        {stories.length === 0 ? (
          <div style={{ color: 'var(--muted)', fontSize: '0.75rem' }}>
            No stories yet — say "main ek recipe share karna chahti hoon"
          </div>
        ) : (
          stories.map((s) => (
            <div key={s.id} className="story-card">
              <div style={{ fontWeight: 600, marginBottom: 4 }}>
                {s.story_type === 'recipe' ? '🍛' : s.story_type === 'advice' ? '💡' : '✨'}{' '}
                {s.story_type.charAt(0).toUpperCase() + s.story_type.slice(1)}
              </div>
              <div>{s.curated_text}</div>
              <div className="lang">🌐 {s.language} · {timeAgo(s.created_at)}</div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
