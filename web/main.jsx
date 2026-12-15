import React, {useState, useEffect} from "react"
import {createRoot} from "react-dom/client"

const statuses = ["Open","In progress","Resolved"]
const states = ["Available","In use","Repair","Retired"]

function Access({account,onDone,cancel}){
  const [message,setMessage] = useState("")
  const [pending,setPending] = useState(false)
  async function submit(e){
    e.preventDefault()
    setPending(true)
    try {
      const res = await fetch(account?"/api/users":"/api/login",{
        method:"POST",headers:{"Content-Type":"application/json",...(account?{Authorization:"Bearer "+account.token}:{})},
        body:JSON.stringify(Object.fromEntries(new FormData(e.currentTarget)))
      })
      const data = await res.json()
      if(!res.ok) setMessage(typeof data.detail==="string"?data.detail:"Check username and password format.")
      else onDone(data)
    } catch {setMessage("Server unavailable. Try again.")}
    finally {setPending(false)}
  }
  return <main><form onSubmit={submit}>
    <h2>{account?"Create account":"Sign in to VAY Desk"}</h2>
    <label>Username<input name="username" required pattern="[a-z0-9_.\-]{1,40}" placeholder="Lowercase letters, digits, dot, dash or underscore"/></label>
    <label>Password (12–128 characters)<input type="password" name="password" required minLength={12} maxLength={128} autoComplete={account?"new-password":"current-password"}/></label>
    {account && <label>Role<select name="role"><option>employee</option><option>technician</option><option>admin</option></select></label>}
    {message && <p role="alert">{message}</p>}
    <button className="primary" disabled={pending}>{account?"Create account":"Sign in"}</button>
    {account && <button type="button" onClick={cancel}>Cancel</button>}
  </form></main>
}

function App(){
  const [account,setAccount] = useState(null)
  const [creating,create] = useState(false)
  const [notice,notify] = useState("")
  function clear(){
    create(false)
    setAccount(null)
    notify("")
  }
  async function logout(){
    try {
      const res = await fetch("/api/logout",{method:"POST",headers:{Authorization:"Bearer "+account.token}})
      if(res.ok || res.status===401) return clear()
    } catch {}
    notify("Sign out failed. Please retry.")
  }
  if(!account) return <Access onDone={setAccount}/>
  return <>
    <header><strong><b>V</b> VAY Desk</strong><span>{account.username} · {account.role}</span>
      {account.role==="admin" && <button onClick={()=>{notify("");create(true)}}>Add user</button>}
      <button onClick={logout}>Sign out</button></header>
    {notice && <center role="status">{notice}</center>}
    {creating ? <Access account={account} cancel={()=>create(false)} onDone={u=>{create(false);notify("Created "+u.username)}}/> :
      <Desk account={account} clear={clear}/>}
  </>
}

function Thread({id,request}){
  const [rows,show] = useState([])
  const [error,report] = useState("")
  const [busy,working] = useState(false)
  const base = "/api/tickets/"+id
  async function run(task){
    working(true)
    report("")
    try {await task()}
    catch(e){report(e.message)}
    finally {working(false)}
  }
  async function api(path,options){
    const res = await request(base+path,options)
    if(!res.ok){
      const {detail} = await res.json()
      throw Error(typeof detail==="string"?detail:"Check your message or file and try again.")
    }
    return res
  }
  async function reload(){
    show(await (await api("/activity")).json())
  }
  useEffect(()=>{run(reload)},[id])
  function submit(e){
    e.preventDefault()
    const form = e.currentTarget
    const data = new FormData(form)
    run(async()=>{
      if(data.has("file")){
        await api("/files",{method:"POST",body:data})
      }else{
        await api("/comments",{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({message:data.get("message")})})
      }
      form.reset()
      await reload()
    })
  }
  async function download(row){
    const blob = await (await api("/files/"+row.id)).blob()
    const link = document.createElement("a")
    link.href = URL.createObjectURL(blob)
    link.download = row.message
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),30000)
  }
  return <div className="thread">
    <h3>Conversation & activity <button disabled={busy} onClick={()=>run(reload)}>Reload</button></h3>
    {rows.map(r=><article key={r.id}>
      <strong>{r.author}</strong> · {r.created_at.replace("T"," ").slice(0,19)} UTC
      {r.kind==="file"?<button disabled={busy} onClick={()=>run(()=>download(r))}>Download {r.message}</button>:
        <p className={r.kind}>{r.message}</p>}
    </article>)}
    {error && <p role="alert">{error}</p>}
    <form onSubmit={submit}>
      <label>Reply<textarea name="message" rows="3" maxLength={4000} required/></label>
      <button className="primary" disabled={busy}>Post reply</button>
    </form>
    <form onSubmit={submit}>
      <label>Attachment · PNG, JPG, PDF or TXT up to 5 MiB
        <input type="file" name="file" required accept=".png,.jpg,.jpeg,.pdf,.txt"/></label>
      <button disabled={busy}>Upload file</button>
    </form>
  </div>
}

function Desk({account,clear}){
  const employee = account.role==="employee"
  async function request(path,options={}){
    const res = await fetch(path,{...options,headers:{...options.headers,Authorization:"Bearer "+account.token}})
    if(res.status===401) clear()
    return res
  }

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
      const res = await request("/api/desk")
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
      const res = await request("/api/"+(assets?"assets":"tickets")+suffix,{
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

    <main>
      <section>{[["Active tickets",open.length],["Urgent",open.filter(t=>t.priority==="Urgent").length],["Assets",data.assets.length],["In repair",data.assets.filter(a=>a.state==="Repair").length]].slice(0,employee?2:4).map(([k,n])=>
        <article key={k}>{k}<strong>{loaded?n:"—"}</strong></article>)}</section>
      <nav>{(employee?["My tickets"]:["Tickets","Assets"]).map((v,i)=><button key={v} disabled={busy} className={assets===!!i?"active":""} onClick={()=>tab(!!i)}>{v}</button>)}
        <button disabled={busy} onClick={refresh}>Refresh</button></nav>
      {error && <p role="alert">{error}</p>}
      {edit ? <><form onSubmit={save}>
        <h2>{edit.id?(edit.name||edit.title):assets?"Register asset":"New ticket"}</h2>
        {assets ? <>
          {!edit.id && <>{field("Asset tag","tag",true)}{field("Device name","name",true)}</>}
          {field("Assigned to","owner")}{choices("Condition","state",states)}
          {edit.id && <div><h3>Ticket history · {edit.tag}</h3>
            {data.tickets.filter(t=>t.asset_id===edit.id).map(t=><p key={t.id}>#{t.id} {t.title} · {t.status}</p>)}</div>}
        </> : edit.id ? <>
          <p>#{edit.id} · {edit.requester} · {edit.priority} · {asset(edit.asset_id)?.tag||"No asset"} · {edit.created_at}</p>
          <p>{edit.details}</p>{!employee && <>{field("Technician","agent")}{choices("Status","status",statuses)}</>}
        </> : <>
          {field("Subject","title",true)}{employee?<input type="hidden" name="requester" value={account.username}/>:field("Requested by","requester",true)}
          {choices("Priority","priority",["Low","Normal","High","Urgent"],"Normal")}
          {!employee && <label>Linked asset<select name="asset_id"><option value="">No asset</option>{data.assets.map(a=><option key={a.id} value={a.id}>{a.tag} · {a.name}</option>)}</select></label>}
          <label>Details<textarea name="details" maxLength="4000" rows="4"/></label>
        </>}
        {!(employee && edit.id) && <button disabled={busy} className="primary">Save</button>}
        <button type="button" disabled={busy} onClick={()=>{select(null);report("")}}>Cancel</button>
      </form>{!assets && edit.id && <Thread key={edit.id} id={edit.id} request={request}/>}</> : <>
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
createRoot(document.getElementById("root")).render(<App/>)
