import React, { useState, useRef, useEffect } from 'react';
import { Avatar, Button, Badge, Input } from '../shared';

const CONVS = [
  { id:1, name:'Yassine Benali', init:'YB', car:'Toyota RAV4', time:'2m', unread:2,
    msgs:[{from:'them',text:'Bonjour! La voiture est-elle disponible du 28 au 30 mai?',t:'10:30'},{from:'me',text:'Oui, disponible. 380 MAD/jour.',t:'10:31'},{from:'them',text:'Possible de faire 350 MAD?',t:'10:33'},{from:'me',text:'Je peux faire 360 MAD/j — mon meilleur prix.',t:'10:34'}]},
  { id:2, name:'Amal Khoury', init:'AK', car:'BMW X5', time:'1h', unread:0,
    msgs:[{from:'them',text:'Bonsoir, livraison aéroport incluse?',t:'09:00'},{from:'me',text:'Oui, +150 MAD pour aéroport Mohammed V.',t:'09:05'}]},
  { id:3, name:'Hassan Tazi', init:'HT', car:'Dacia Duster', time:'3h', unread:1,
    msgs:[{from:'them',text:'Disponible pour une semaine complète?',t:'07:00'}]},
];

const NEGS = [
  { id:1, renter:'Yassine Benali', init:'YB', car:'Toyota RAV4', days:2, listed:760,
    offers:[{from:'renter',amt:700,msg:'Offre initiale',t:'10:30'},{from:'agency',amt:720,msg:'Contre-offre',t:'10:45'}]},
  { id:2, renter:'Amal Khoury', init:'AK', car:'BMW X5', days:4, listed:3600,
    offers:[{from:'renter',amt:3000,msg:'Offre initiale',t:'09:00'}]},
];

function ConvList({ convs, active, onSelect }) {
  return (
    <div className="w-60 flex-shrink-0 border-r border-gray-100 bg-white overflow-y-auto">
      <div className="p-3 border-b border-gray-100">
        <Input placeholder="Search conversations..." className="mb-0" />
      </div>
      {convs.map(c => (
        <div key={c.id} onClick={() => onSelect(c.id)}
          className={`p-3 border-b border-gray-50 cursor-pointer transition-colors ${c.id === active ? 'bg-amber-50' : 'hover:bg-gray-50'}`}>
          <div className="flex items-center gap-2.5">
            <Avatar initials={c.init} size="sm" />
            <div className="flex-1 min-w-0">
              <div className="flex justify-between items-center">
                <span className={`text-sm truncate ${c.unread ? 'font-bold' : 'font-medium'} text-gray-800`}>{c.name}</span>
                <span className="text-xs text-gray-400 flex-shrink-0 ml-1">{c.time}</span>
              </div>
              <div className="flex justify-between items-center mt-0.5">
                <span className="text-xs text-gray-500 truncate">{c.car}</span>
                {c.unread > 0 && <span className="bg-[#BA7517] text-amber-50 rounded-full text-xs w-4 h-4 flex items-center justify-center font-bold flex-shrink-0">{c.unread}</span>}
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function NegPanel({ negs, onAccept, onCounter, onDecline }) {
  const [counters, setCounters] = useState({});
  return (
    <div className="w-72 flex-shrink-0 border-l border-gray-100 bg-white p-4 overflow-y-auto">
      <div className="font-semibold text-sm mb-3 flex items-center gap-2">🤝 Negotiations <Badge variant="warning">{negs.length}</Badge></div>
      {negs.length === 0 ? <p className="text-xs text-gray-400 text-center py-4">No active negotiations</p> : negs.map(n => (
        <div key={n.id} className="border border-gray-100 rounded-xl p-3 mb-3">
          <div className="font-semibold text-xs mb-0.5">{n.renter} — {n.car}</div>
          <div className="text-xs text-gray-500 mb-2">Listed: <span className="font-semibold text-[#BA7517]">{n.listed.toLocaleString()} MAD</span> · {n.days} days</div>
          <div className="space-y-1.5 mb-3">
            {n.offers.map((o, i) => (
              <div key={i} className={`flex justify-between text-xs p-1.5 rounded-lg ${o.from === 'renter' ? 'bg-amber-50' : 'bg-gray-50'}`}>
                <span className={`font-semibold ${o.from === 'renter' ? 'text-[#854F0B]' : 'text-gray-700'}`}>
                  {o.from === 'renter' ? n.renter : 'You'}: {o.amt.toLocaleString()} MAD
                </span>
                <span className="text-gray-400">{o.t}</span>
              </div>
            ))}
          </div>
          <div className="flex gap-1.5 mb-2">
            <input type="number" placeholder="Counter…" value={counters[n.id] || ''} onChange={e => setCounters(c => ({ ...c, [n.id]: e.target.value }))}
              className="flex-1 border border-gray-200 rounded-lg px-2 py-1 text-xs focus:outline-none focus:border-amber-400" />
            <button onClick={() => { if (counters[n.id]) { onCounter(n.id, Number(counters[n.id])); setCounters(c => ({ ...c, [n.id]: '' })); } }}
              className="bg-gray-100 hover:bg-gray-200 rounded-lg px-2 py-1 text-xs font-medium transition-colors">↔</button>
          </div>
          <div className="flex gap-1.5">
            <button onClick={() => onAccept(n.id)} className="flex-1 bg-green-50 text-green-700 rounded-lg py-1 text-xs font-semibold hover:bg-green-100 transition-colors">✓ Accept</button>
            <button onClick={() => onDecline(n.id)} className="flex-1 bg-red-50 text-red-600 rounded-lg py-1 text-xs font-semibold hover:bg-red-100 transition-colors">✕ Decline</button>
          </div>
        </div>
      ))}
    </div>
  );
}

export default function ChatNegotiate({ showNeg = false }) {
  const [convs, setConvs] = useState(CONVS);
  const [negs, setNegs] = useState(NEGS);
  const [activeId, setActiveId] = useState(1);
  const [panel, setPanel] = useState(showNeg ? 'neg' : 'chat');
  const [text, setText] = useState('');
  const msgRef = useRef();

  const active = convs.find(c => c.id === activeId);

  const openConv = (id) => {
    setConvs(cs => cs.map(c => c.id === id ? { ...c, unread: 0 } : c));
    setActiveId(id);
  };

  const sendMsg = () => {
    if (!text.trim() || !active) return;
    setConvs(cs => cs.map(c => c.id === activeId
      ? { ...c, msgs: [...c.msgs, { from: 'me', text: text.trim(), t: new Date().toLocaleTimeString('fr', { hour:'2-digit', minute:'2-digit' }) }] }
      : c));
    setText('');
  };

  useEffect(() => { if (msgRef.current) msgRef.current.scrollTop = msgRef.current.scrollHeight; }, [active?.msgs.length]);

  const negAccept = (id) => { setNegs(ns => ns.filter(n => n.id !== id)); };
  const negCounter = (id, amt) => {
    setNegs(ns => ns.map(n => n.id === id
      ? { ...n, offers: [...n.offers, { from: 'agency', amt, msg: 'Counter', t: new Date().toLocaleTimeString('fr', { hour:'2-digit', minute:'2-digit' }) }] }
      : n));
  };
  const negDecline = (id) => setNegs(ns => ns.filter(n => n.id !== id));

  return (
    <div className="flex border border-gray-100 rounded-xl overflow-hidden bg-white" style={{ height: 560 }}>
      <ConvList convs={convs} active={activeId} onSelect={openConv} />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        {active && (
          <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-100 bg-white">
            <Avatar initials={active.init} size="sm" />
            <div><div className="font-semibold text-sm">{active.name}</div><div className="text-xs text-gray-500">{active.car}</div></div>
            <div className="ml-auto flex gap-2">
              <div className="flex bg-gray-100 rounded-lg p-0.5">
                <button onClick={() => setPanel('chat')} className={`px-3 py-1 rounded-md text-xs font-semibold transition-all ${panel === 'chat' ? 'bg-[#BA7517] text-amber-50' : 'text-gray-500'}`}>Chat</button>
                <button onClick={() => setPanel('neg')} className={`px-3 py-1 rounded-md text-xs font-semibold transition-all flex items-center gap-1 ${panel === 'neg' ? 'bg-[#BA7517] text-amber-50' : 'text-gray-500'}`}>
                  🤝 Negotiate {negs.length > 0 && <span className="bg-amber-200 text-amber-800 rounded-full text-xs px-1">{negs.length}</span>}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Messages */}
        <div ref={msgRef} className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">
          {active?.msgs.map((m, i) => (
            <div key={i} className={`flex ${m.from === 'me' ? 'justify-end' : 'justify-start'}`}>
              <div>
                <div className={`max-w-xs px-3 py-2 rounded-2xl text-sm leading-relaxed ${m.from === 'me' ? 'bg-[#BA7517] text-amber-50 rounded-br-sm' : 'bg-gray-100 text-gray-800 rounded-bl-sm'}`}>{m.text}</div>
                <div className={`text-xs text-gray-400 mt-1 ${m.from === 'me' ? 'text-right' : ''}`}>{m.t}</div>
              </div>
            </div>
          ))}
        </div>

        {/* Input */}
        <div className="p-3 border-t border-gray-100 flex gap-2">
          <input value={text} onChange={e => setText(e.target.value)} onKeyDown={e => e.key === 'Enter' && sendMsg()}
            placeholder="Type a message..." className="flex-1 border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-amber-400" />
          <button className="text-gray-400 hover:text-gray-600 px-2">📎</button>
          <button onClick={sendMsg} className="bg-[#BA7517] hover:bg-[#854F0B] text-amber-50 rounded-xl px-4 py-2 text-sm font-semibold transition-colors">Send</button>
        </div>
      </div>

      {panel === 'neg' && <NegPanel negs={negs} onAccept={negAccept} onCounter={negCounter} onDecline={negDecline} />}
    </div>
  );
}
