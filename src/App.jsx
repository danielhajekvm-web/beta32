import React, { useEffect, useMemo, useState } from 'react'
import { initializeApp } from 'firebase/app'
import {
  getFirestore, collection, onSnapshot, addDoc, serverTimestamp,
  query, where, doc, deleteDoc, updateDoc, setDoc
} from 'firebase/firestore'
import {
  DollarSign, Truck, Plus, Trash2, Edit, Save, X, Briefcase,
  ChevronLeft, ChevronRight, Printer, Search,
  History as HistoryIcon, Upload,
  Settings as SettingsIcon, RotateCcw, CheckCircle2 as CheckCircle2Icon
} from 'lucide-react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'

const appId = import.meta.env.VITE_APP_ID || 'business-manager'
const fbCfgStr = import.meta.env.VITE_FIREBASE_CONFIG
const fbCfg = typeof fbCfgStr === 'string' ? JSON.parse(fbCfgStr) : fbCfgStr
const app = initializeApp(fbCfg)
const db = getFirestore(app)

const Views = {
  TRANSACTIONS: 'TRANSACTIONS',
  RETURNS: 'RETURNS',
  GRAPH: 'GRAPH',
  HISTORY: 'HISTORY',
  SETTINGS: 'SETTINGS'
}

const moneyCZ = (n, d0=true) => Number(n||0).toLocaleString('cs-CZ', d0 ? {minimumFractionDigits:0, maximumFractionDigits:0} : {minimumFractionDigits:2, maximumFractionDigits:2})
const fmtPhone = (raw) => {
  if (!raw) return ''
  let s = String(raw).replace(/\D+/g,'')
  if (s.startsWith('420')) s = '+' + s.slice(0,3) + ' ' + s.slice(3).replace(/(\d{3})(?=\d)/g, '$1 ').trim()
  else s = s.replace(/(\d{3})(?=\d)/g, '$1 ').trim()
  return s
}

export default function App(){
  const [current, setCurrent] = useState(Views.TRANSACTIONS)
  const [transactions, setTransactions] = useState([])
  const [returnsList, setReturnsList] = useState([])
  const [history, setHistory] = useState([])
  const [sellers, setSellers] = useState([])
  const [drivers, setDrivers] = useState([])
  const [exchangeRate, setExchangeRate] = useState(5.6)
  const [weekOffset, setWeekOffset] = useState(0)

  // live data
  useEffect(()=>{
    const unsubTx = onSnapshot(query(collection(db, `/artifacts/${appId}/public/data/transactions`)), snap => {
      setTransactions(snap.docs.map(d=>({id:d.id, ...d.data()})))
    })
    const unsubRet = onSnapshot(query(collection(db, `/artifacts/${appId}/public/data/returns`)), snap => {
      setReturnsList(snap.docs.map(d=>({id:d.id, ...d.data()})))
    })
    const unsubHist = onSnapshot(query(collection(db, `/artifacts/${appId}/public/data/history`)), snap => {
      setHistory(snap.docs.map(d=>({id:d.id, ...d.data()})))
    })
    const unsubSellers = onSnapshot(query(collection(db, `/artifacts/${appId}/public/data/sellers`)), snap => {
      setSellers(snap.docs.map(d=>({id:d.id, ...d.data()})))
    })
    const unsubDrivers = onSnapshot(query(collection(db, `/artifacts/${appId}/public/data/drivers`)), snap => {
      setDrivers(snap.docs.map(d=>({id:d.id, ...d.data()})))
    })
    const unsubSettings = onSnapshot(query(collection(db, `/artifacts/${appId}/public/data/settings`)), snap => {
      const s = snap.docs.map(d=>d.data())
      const rate = s.find(x=>x.key==='plnToCzk')?.value
      if (rate) setExchangeRate(parseFloat(rate))
    })
    return ()=>{
      unsubTx?.(); unsubRet?.(); unsubHist?.(); unsubSellers?.(); unsubDrivers?.(); unsubSettings?.();
    }
  },[])

  // week compute
  const {startOfWeek, endExclusive} = useMemo(()=>{
    const now = new Date()
    const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + weekOffset * 7)
    const day = target.getDay() || 7 // Mon=1..Sun=7
    const monday = new Date(target); monday.setDate(target.getDate() - (day-1)); monday.setHours(0,0,0,0)
    const nextMon = new Date(monday); nextMon.setDate(monday.getDate()+7)
    return {startOfWeek: monday, endExclusive: nextMon}
  }, [weekOffset])

  const filteredTransactions = useMemo(()=>{
    return transactions.filter(t=>{
      let dt = t.saleDate ? new Date(t.saleDate) : (t.createdAt && typeof t.createdAt.toDate==='function' ? t.createdAt.toDate() : null)
      if (!dt) return false
      return dt >= startOfWeek && dt < endExclusive
    }).sort((a,b)=>{
      const da = a.saleDate ? new Date(a.saleDate) : 0
      const dbb = b.saleDate ? new Date(b.saleDate) : 0
      return dbb - da
    })
  }, [transactions, startOfWeek, endExclusive])

  const sumPurchaseCzk = useMemo(()=>filteredTransactions.reduce((s,t)=> s + Number(t.purchasePricePln||0)*Number(exchangeRate||0), 0), [filteredTransactions, exchangeRate])
  const sumSelling = useMemo(()=>filteredTransactions.reduce((s,t)=> s + Number(t.sellingPriceCzk||0), 0), [filteredTransactions])
  const sumProfit = useMemo(()=>filteredTransactions.reduce((s,t)=>{
    const purchase = Number(t.purchasePricePln||0)*Number(exchangeRate||0)
    const selling = Number(t.sellingPriceCzk||0)
    const explicit = Number(t.netProfitCzk||0)
    return s + (explicit || (selling - purchase))
  },0), [filteredTransactions, exchangeRate])

  const handleAddToReturns = async (item)=>{
    try{
      await setDoc(
        doc(db, `/artifacts/${appId}/public/data/returns`, item.id),
        {
          transactionId: item.id,
          itemName: item.itemName || '',
          note: item.note || '',
          seller: item.seller || '',
          sellingPriceCzk: Number(item.sellingPriceCzk || 0),
          deliveryCity: item.deliveryCity || '',
          customerAddress: item.customerAddress || '',
          customerContact: item.customerContact || '',
          customerPhone2: item.customerPhone2 || '',
          returned: false,
          createdAt: serverTimestamp(),
        },
        { merge: true }
      )

      await addDoc(collection(db, `/artifacts/${appId}/public/data/history`),{
        action: 'Přidáno do vrácení',
        docId: item.id,
        details: `Položka '${item.itemName}' přidána do Vrácení starých motorů.`,
        timestamp: serverTimestamp(),
      })
      alert('Přidáno do vrácení.')
    }catch(e){
      console.error(e)
      alert('Chyba při přidávání do vrácení.')
    }
  }

  const handleReturnedToggle = async (row)=>{
    try{
      await updateDoc(doc(db, `/artifacts/${appId}/public/data/returns`, row.id), {
        returned: !row.returned,
        returnedAt: serverTimestamp()
      })
    }catch(e){ console.error(e) }
  }

  return (
    <div className="container">
      <div className="hstack" style={{justifyContent:'space-between', marginBottom:16}}>
        <h1 className="hstack"><Briefcase /> <span>Business Manager</span></h1>
        <div className="nav">
          <button className={current===Views.TRANSACTIONS?'active':''} onClick={()=>setCurrent(Views.TRANSACTIONS)}>Transakce</button>
          <button className={current===Views.RETURNS?'active':''} onClick={()=>setCurrent(Views.RETURNS)}>Vrácení</button>
          <button className={current===Views.GRAPH?'active':''} onClick={()=>setCurrent(Views.GRAPH)}>Grafy</button>
          <button className={current===Views.HISTORY?'active':''} onClick={()=>setCurrent(Views.HISTORY)}>Historie</button>
        </div>
      </div>

      {current===Views.TRANSACTIONS && (
        <div className="vstack">
          <div className="hstack" style={{justifyContent:'space-between'}}>
            <div className="hstack">
              <button className="btn ghost" onClick={()=>setWeekOffset(w=>w-1)}><ChevronLeft/>Předchozí týden</button>
              <button className="btn ghost" onClick={()=>setWeekOffset(0)}>Tento týden</button>
              <button className="btn ghost" onClick={()=>setWeekOffset(w=>w+1)}>Další týden<ChevronRight/></button>
            </div>
            <div className="badge">Kurz PLN→CZK: {moneyCZ(exchangeRate, false)}</div>
          </div>

          {/* KPIs */}
          <div className="kpis">
            <div className="kpi"><h4>Nákup (CZK)</h4><div>{moneyCZ(sumPurchaseCzk)}</div></div>
            <div className="kpi"><h4>Prodej (CZK)</h4><div>{moneyCZ(sumSelling)}</div></div>
            <div className="kpi"><h4>Čistý zisk (CZK)</h4><div>{moneyCZ(sumProfit)}</div></div>
            <div className="kpi"><h4>Počet záznamů</h4><div>{filteredTransactions.length}</div></div>
          </div>

          <div className="card">
            <h2>Seznam záznamů</h2>
            <div style={{overflowX:'auto'}}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Datum prodeje</th>
                    <th>Položka</th>
                    <th>Značka</th>
                    <th>Model</th>
                    <th>Poznámka</th>
                    <th>Prodejce</th>
                    <th>Dodavatel</th>
                    <th>Nákup (CZK)</th>
                    <th>Prodej (CZK)</th>
                    <th>Zisk</th>
                    <th>Město</th>
                    <th>Adresa zákazníka</th>
                    <th>Zák. Tel.</th>
                    <th>Akce</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTransactions.map(item => {
                    const purchaseCzk = Number(item.purchasePricePln||0)*Number(exchangeRate||0)
                    const selling = Number(item.sellingPriceCzk||0)
                    const profit = Number(item.netProfitCzk||0) || (selling - purchaseCzk)
                    const tel1 = fmtPhone(item.customerContact)
                    const tel2 = fmtPhone(item.customerPhone2)
                    return (
                      <tr key={item.id}>
                        <td>{item.saleDate ? new Date(item.saleDate).toLocaleDateString('cs-CZ') : ''}</td>
                        <td>{item.itemName}</td>
                        <td>{item.brand}</td>
                        <td>{item.model}</td>
                        <td>{item.note}</td>
                        <td>{item.seller}</td>
                        <td>{item.supplier}</td>
                        <td>{moneyCZ(purchaseCzk)}</td>
                        <td>{moneyCZ(selling)}</td>
                        <td>{moneyCZ(profit)}</td>
                        <td>{item.deliveryCity}</td>
                        <td>{item.customerAddress}</td>
                        <td>
                          <div>{tel1}</div>
                          {tel2 && <div className="small">{tel2}</div>}
                        </td>
                        <td className="hstack">
                          <button className="btn warn" onClick={()=>handleAddToReturns(item)} title="Přidat do vrácení"><RotateCcw/></button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {current===Views.RETURNS && (
        <div className="card">
          <h2 className="hstack"><RotateCcw/> <span>Vrácení starých motorů</span></h2>
          <div style={{overflowX:'auto'}}>
            <table className="table">
              <thead>
                <tr>
                  <th>Položka</th>
                  <th>Poznámka</th>
                  <th>Kdo prodal</th>
                  <th>Prodej (Kč)</th>
                  <th>Město</th>
                  <th>Adresa</th>
                  <th>Telefon</th>
                  <th>Stav</th>
                </tr>
              </thead>
              <tbody>
                {returnsList.map(row => (
                  <tr key={row.id} className={row.returned ? 'row-returned' : ''}>
                    <td>{row.itemName}</td>
                    <td>{row.note}</td>
                    <td>{row.seller}</td>
                    <td>{moneyCZ(row.sellingPriceCzk)}</td>
                    <td>{row.deliveryCity}</td>
                    <td>{row.customerAddress}</td>
                    <td>
                      <div>{fmtPhone(row.customerContact)}</div>
                      {row.customerPhone2 && <div className="small">{fmtPhone(row.customerPhone2)}</div>}
                    </td>
                    <td>
                      <button className="btn secondary" onClick={()=>handleReturnedToggle(row)}>
                        {row.returned ? 'Vráceno' : 'Označit jako vráceno'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {current===Views.GRAPH && (
        <div className="card">
          <h2>Prodej po dnech (týden)</h2>
          <div style={{width:'100%', height:320}}>
            <ResponsiveContainer width="100%" height={320}>
              <BarChart data={
                (()=>{
                  const map = new Map()
                  for(let i=0;i<7;i++){ const d = new Date(startOfWeek); d.setDate(d.getDate()+i); map.set(d.toLocaleDateString('cs-CZ'),0) }
                  filteredTransactions.forEach(t=>{
                    const dt = t.saleDate ? new Date(t.saleDate) : null
                    if (!dt) return
                    const key = dt.toLocaleDateString('cs-CZ')
                    map.set(key, (map.get(key)||0) + Number(t.sellingPriceCzk||0))
                  })
                  return Array.from(map.entries()).map(([name, czk])=>({name, czk}))
                })()
              }>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" />
                <YAxis tickFormatter={(v)=>moneyCZ(v)} />
                <Tooltip formatter={(v)=>moneyCZ(v)} />
                <Bar dataKey="czk" name="Prodej (CZK)" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {current===Views.HISTORY && (
        <div className="card">
          <h2 className="hstack"><HistoryIcon/> <span>Historie</span></h2>
          <ul>
            {history.sort((a,b)=> (b.timestamp?.seconds||0) - (a.timestamp?.seconds||0)).map(h=>(
              <li key={h.id} className="hstack"><CheckCircle2Icon/>{h.action} — <span className="small">{h.details}</span></li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
