import { useState, useEffect } from "react";
import { fetchListings, sendMessage } from "../api";
import { LISTING_TYPES } from "./DepositForm";

// ─── ANNONCES PUBLIÉES ───────────────────────────────────────
const TYPE_LABEL = Object.fromEntries(LISTING_TYPES.map(t => [t.key, t.title]));

const formatPrice = price => {
  const n = parseFloat(String(price || "").replace(",", "."));
  return n > 0 ? `${n.toLocaleString("fr-FR")} €` : "Prix sur demande";
};

const tag = {fontSize:8,letterSpacing:"0.25em",textTransform:"uppercase",padding:"3px 9px",border:"1px solid #1a1610",color:"#6a5a40"};
const errorBox = {marginTop:12,padding:"10px 14px",border:"1px solid #3a1410",background:"#0e0604",fontSize:10,letterSpacing:"0.1em",color:"#8a4030",lineHeight:1.6};

function ContactSeller({ id }) {
  const [form, setForm] = useState({ name: "", email: "", message: "" });
  const [state, setState] = useState("idle"); // idle | sending | sent
  const [error, setError] = useState(null);
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const ready = form.name.trim() && form.email.trim() && form.message.trim();

  const send = async () => {
    if (!ready || state === "sending") return;
    setState("sending"); setError(null);
    try {
      await sendMessage(id, form);
      setState("sent");
    } catch (e) { setError(e.message); setState("idle"); }
  };

  if (state === "sent") return (
    <div style={{marginTop:14,padding:"12px 14px",border:"1px solid #2a4a18",background:"#080d06",fontSize:10,letterSpacing:"0.1em",color:"#4a6a38",lineHeight:1.7}}>
      ◎ Message envoyé. Le vendeur vous répondra directement par e-mail.
    </div>
  );

  return (
    <div style={{marginTop:14,padding:"16px",border:"1px solid #1a1610",background:"#080806"}}>
      <div className="form-grid">
        <div className="form-field"><label className="form-label">Votre nom *</label>
          <input className="form-input" value={form.name} onChange={e=>set("name",e.target.value)} maxLength={120}/></div>
        <div className="form-field"><label className="form-label">Votre email *</label>
          <input className="form-input" type="email" value={form.email} onChange={e=>set("email",e.target.value)} maxLength={200}/></div>
        <div className="form-field full"><label className="form-label">Message *</label>
          <textarea className="form-textarea" style={{minHeight:80}} value={form.message} onChange={e=>set("message",e.target.value)} maxLength={2000}
            placeholder="Bonjour, cette annonce est-elle toujours disponible ?"/></div>
      </div>
      <button className="form-submit" style={{marginTop:12,opacity:ready&&state!=="sending"?1:0.4}} onClick={send}>
        {state === "sending" ? "Envoi en cours..." : "Envoyer le message"}
      </button>
      <p style={{fontSize:9,letterSpacing:"0.08em",color:"#2a2018",marginTop:8,lineHeight:1.6}}>
        Votre adresse n'est transmise qu'au vendeur, pour qu'il puisse vous répondre. L'adresse du vendeur reste confidentielle.
      </p>
      {error && <div style={errorBox}>⚠ {error}</div>}
    </div>
  );
}

export function ListingsPage({ onDeposit }) {
  const [listings, setListings] = useState(null);
  const [error, setError] = useState(null);
  const [openId, setOpenId] = useState(null);

  const load = () => {
    setError(null); setListings(null);
    fetchListings().then(setListings).catch(e => setError(e.message));
  };
  useEffect(load, []);

  return (
    <div className="section" style={{paddingTop:100}}>
      <div className="section-kicker">Annonces de la communauté</div>
      <div className="section-title">Montres et pièces à restaurer,<em>déposées par les particuliers</em></div>

      {error && (
        <div style={errorBox}>⚠ {error}{" "}
          <button onClick={load} style={{marginLeft:8,padding:"4px 10px",background:"transparent",border:"1px solid #3a1410",color:"#8a4030",fontFamily:"DM Mono, monospace",fontSize:9,letterSpacing:"0.2em",textTransform:"uppercase",cursor:"pointer"}}>Réessayer</button>
        </div>
      )}
      {!error && listings === null && (
        <div className="status-bar"><div className="dot-pulse"/><span className="status-txt">Chargement des annonces...</span></div>
      )}
      {listings && listings.length === 0 && (
        <div className="empty">
          <div className="empty-glyph">◌</div>
          <p className="empty-msg">Aucune annonce publiée pour le moment</p>
          <div style={{marginTop:24}}><button className="btn-secondary" onClick={onDeposit}>Déposer la première annonce</button></div>
        </div>
      )}

      {listings && listings.map(item => (
        <div className="card" key={item.ref} style={{padding:"22px 26px"}}>
          <div style={{display:"flex",justifyContent:"space-between",gap:16,flexWrap:"wrap",alignItems:"flex-start"}}>
            <div style={{flex:1,minWidth:220}}>
              <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:10}}>
                <span style={tag}>{TYPE_LABEL[item.type] || item.type}</span>
                {item.condition && <span style={{...tag,color:"#c86030",borderColor:"#2a1e10"}}>Restauration {item.condition}</span>}
              </div>
              <div style={{fontFamily:"Cormorant Garamond, serif",fontSize:22,color:"#ece4d4",lineHeight:1.25}}>{item.model}</div>
              {item.movement && <div style={{fontSize:10,letterSpacing:"0.1em",color:"#6a5a40",marginTop:4}}>Mouvement : {item.movement}</div>}
            </div>
            <div style={{textAlign:"right"}}>
              <div style={{fontFamily:"Cormorant Garamond, serif",fontSize:26,color:"#c86030",lineHeight:1}}>{formatPrice(item.price)}</div>
              <div style={{fontSize:9,letterSpacing:"0.15em",color:"#4a3e28",marginTop:6}}>
                {item.negotiable === "oui" ? "Négociable" : "Prix ferme"}{Number(item.qty) > 1 ? ` · ${item.qty} pièces` : ""}
              </div>
            </div>
          </div>
          <p style={{fontSize:12,color:"#7a6a50",lineHeight:1.8,margin:"14px 0",whiteSpace:"pre-wrap"}}>{item.description}</p>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}>
            <span style={{fontSize:9,letterSpacing:"0.2em",textTransform:"uppercase",color:"#3a3020"}}>
              {item.location} · {new Date(item.createdAt).toLocaleDateString("fr-FR")} · {item.ref}
            </span>
            <button className="card-link" onClick={()=>setOpenId(openId===item.ref?null:item.ref)}
              style={{background:"transparent",border:"1px solid #2a2018",padding:"8px 14px",cursor:"pointer",fontFamily:"DM Mono, monospace"}}>
              {openId===item.ref ? "Fermer" : "Contacter le vendeur →"}
            </button>
          </div>
          {openId===item.ref && <ContactSeller id={item.ref}/>}
        </div>
      ))}
    </div>
  );
}
