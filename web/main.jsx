import React, {useState, useEffect} from "react"
import {createRoot} from "react-dom/client"

const statuses = ["Open","In progress","Resolved"]
const states = ["Available","In use","Repair","Retired"]

function Desk(){
  const [data,setData] = useState({assets:[],tickets:[]})
  const [assets,switchTab] = useState(false)
  const [edit,select] = useState(null)
  const [search,find] = useState("")
  const [filter,filterBy] = useState("")
  const [error,report] = useState("")
  const [busy,setBusy] = useState(false)
  const [loaded,ready] = useState(false)
  const asset = id => data.assets.find(a=>a.id===id)
  const open = data.tickets.filter(t=>t.status!=="Resolved")
  const rows = (assets?data.assets:data.tickets).filter(r=>
    (!filter || (r.state || r.status)===filter) &&
    [...Object.values(r),asset(r.asset_id)?.tag].join(" ").toLowerCase().includes(search.toLowerCase()))

  async function refresh(){
    try {
      const res = await fetch("/api/desk")
      if(!res.ok) throw Error()
      setData(await res.json())
      ready(true)
      report("")
    } catch {report("Unable to refresh records. Check the server and retry.")}
  }
  useEffect(()=>{refresh()},[])
  function tab(next){
    switchTab(next)
    find("")
    filterBy("")
    select(null)
  }
  async function save(event){
    event.preventDefault()
    const body = Object.fromEntries(new FormData(event.currentTarget))
    if("asset_id" in body) body.asset_id = Number(body.asset_id)||null
    const suffix = edit.id ? "/"+edit.id+(assets?"/assignment":"/triage") : ""
    setBusy(true)
    try{
      const res = await fetch("/api/"+(assets?"assets":"tickets")+suffix,{
        method:edit.id?"PUT":"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)
      })
      if(!res.ok){
        const {detail} = await res.json()
        throw Error(typeof detail==="string"?detail:"Check the required fields and lengths.")
      }
      tab(assets)
      await refresh()
    }catch(e){report(e.message)}
    finally{setBusy(false)}
  }
  const field = (label,name,required=false)=><label>{label}<input name={name} maxLength="150" required={required} defaultValue={edit?.[name]}/></label>
  const choices = (label,name,list,value)=><label>{label}<select name={name} defaultValue={edit?.[name]||value}>{list.map(v=><option key={v}>{v}</option>)}</select></label>
  return <>
    <header><strong><b>V</b> VAY Desk</strong><small>IT OPERATIONS</small></header>
    <main>
      <section>{[["Active tickets",open.length],["Urgent",open.filter(t=>t.priority==="Urgent").length],["Assets",data.assets.length],["In repair",data.assets.filter(a=>a.state==="Repair").length]].map(([k,n])=>
        <article key={k}>{k}<strong>{loaded?n:"—"}</strong></article>)}</section>
      <nav>{["Tickets","Assets"].map((v,i)=><button key={v} disabled={busy} className={assets===!!i?"active":""} onClick={()=>tab(!!i)}>{v}</button>)}
        <button disabled={busy} onClick={refresh}>Refresh</button></nav>
      {error && <p role="alert">{error}</p>}
      {edit ? <form onSubmit={save}>
        <h2>{edit.id?(edit.name||edit.title):assets?"Register asset":"New ticket"}</h2>
        {assets ? <>
          {!edit.id && <>{field("Asset tag","tag",true)}{field("Device name","name",true)}</>}
          {field("Assigned to","owner")}{choices("Condition","state",states)}
          {edit.id && <div><h3>Ticket history · {edit.tag}</h3>
            {data.tickets.filter(t=>t.asset_id===edit.id).map(t=><p key={t.id}>#{t.id} {t.title} · {t.status}</p>)}</div>}
        </> : edit.id ? <>
          <p>#{edit.id} · {edit.requester} · {edit.priority} · {asset(edit.asset_id)?.tag||"No asset"} · {edit.created_at}</p>
          <p>{edit.details}</p>{field("Technician","agent")}{choices("Status","status",statuses)}
        </> : <>
          {field("Subject","title",true)}{field("Requested by","requester",true)}
          {choices("Priority","priority",["Low","Normal","High","Urgent"],"Normal")}
          <label>Linked asset<select name="asset_id"><option value="">No asset</option>{data.assets.map(a=><option key={a.id} value={a.id}>{a.tag} · {a.name}</option>)}</select></label>
          <label>Details<textarea name="details" maxLength="4000" rows="4"/></label>
        </>}
        <button disabled={busy} className="primary">Save</button>
        <button type="button" disabled={busy} onClick={()=>{select(null);report("")}}>Cancel</button>
      </form> : <>
        <aside><input aria-label="Search" placeholder="Search records…" value={search} onChange={e=>find(e.target.value)}/>
          <select aria-label="Filter" value={filter} onChange={e=>filterBy(e.target.value)}><option value="">All states</option>{(assets?states:statuses).map(s=><option key={s}>{s}</option>)}</select>
          <button disabled={!loaded||busy} className="primary" onClick={()=>select({})}>+ {assets?"Register asset":"New ticket"}</button></aside>
        {rows.map(r=><button key={r.id} className="row" onClick={()=>select(r)}>
          <span>{r.tag||"#"+r.id}</span><div><strong>{r.name||r.title}</strong>{assets?r.owner||"Unassigned":[r.requester,asset(r.asset_id)?.tag,r.agent||"Unassigned"].filter(Boolean).join(" · ")}</div>
          <span className={r.priority}>{r.priority}</span><em>{r.state||r.status}</em>
        </button>)}
        {!rows.length && <center>{!loaded?"Waiting for records…":filter||search?"No matching records":assets?"Register a device to track its support history.":"Create your first ticket to start the queue."}</center>}
      </>}
    </main>
  </>
}
createRoot(document.getElementById("root")).render(<Desk/>)
