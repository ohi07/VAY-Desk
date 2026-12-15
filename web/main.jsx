import {PanelLeft,Monitor,UserPlus,UserRound,Archive,Wrench,Ticket,Inbox,Clock,CheckCircle,Moon,Sun,LogOut,RefreshCw} from "lucide-react"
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
  return <main className="access"><form onSubmit={submit}><Brand/>
    <h2>{account?"Create account":"Sign in to VAY Desk"}</h2>
    <label>Username<input name="username" required pattern="[a-z0-9_.\-]{1,40}" placeholder="Lowercase letters, digits, dot, dash or underscore"/></label>
    <label>Password (12–128 characters)<input type="password" name="password" required minLength={12} maxLength={128} autoComplete={account?"new-password":"current-password"}/></label>
    {account && <label>Role<select name="role"><option>employee</option><option>technician</option><option>admin</option></select></label>}
    {message && <p role="alert">{message}</p>}
    <button className="primary" disabled={pending}>{account?"Create account":"Sign in"}</button>
    {account && <button type="button" onClick={cancel}>Cancel</button>}
  </form></main>
}

function Brand(){
  return <svg aria-hidden="true" viewBox="0 0 36 36"><path fill="#45d7ba" d="M0 4h10l10 19-5 10zM16 4h7l-4 8zM27 4h9L21 33h-4l-2-4z"/></svg>
}

function App(){
  const [dark,theme] = useState(()=>localStorage.getItem("vay-theme")==="dark")
  useEffect(()=>{document.documentElement.dataset.theme=dark?"dark":"light"},[dark])
  function toggle(){
    localStorage.setItem("vay-theme",dark?"light":"dark")
    theme(!dark)
  }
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
    {notice && <center role="status">{notice}</center>}
    {creating ? <Access account={account} cancel={()=>create(false)} onDone={u=>{create(false);notify("Created "+u.username)}}/> :
      <Desk account={account} clear={clear} dark={dark} toggle={toggle} addUser={()=>{notify("");create(true)}} logout={logout}/>}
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

const priorities = ["Urgent","High","Normal","Low"]
const colors = ["#13ac95","#778af4","#e4aa46","#a492bd"]

function Chart({title,values,records,field,onPick,ring}){
  const counts = values.map(v=>records.filter(r=>r[field]===v).length)
  const percent = n=>100*n/(records.length||1)
  let end = 0
  const stops = counts.map((n,i)=>{
    const start = end
    end += percent(n)
    return colors[i]+" "+start+"% "+end+"%"
  })
  return <article>
    <h3>{title}</h3>
    <div className="plot">
      {ring && <div className="ring" aria-hidden="true" style={{background:records.length?"conic-gradient("+stops.join(",")+")":"var(--line)"}}>
        <div>{records.length}<small>Total</small></div>
      </div>}
      <div className="legend">{values.map((v,i)=>
        <button key={v} onClick={()=>onPick(v)} aria-label={"Filter "+title+" by "+v+" ("+counts[i]+")"}>
          {ring && <i style={{background:colors[i]}}/>}{v}
          {!ring && <span className="track"><div style={{width:percent(counts[i])+"%",background:colors[3-i]}}/></span>}
          <b>{counts[i]}</b>
        </button>)}</div>
    </div>
  </article>
}

function Desk({account,clear,dark,toggle,addUser,logout}){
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
    choose("")
    sort("Newest")
    report("")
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
  const [compact,collapse] = useState(false)
  const [priority,choose] = useState("")
  const [order,sort] = useState("Newest")
  const list = rows.filter(r=>!priority||(assets?(r.owner?"Assigned":"Unassigned"):r.priority)===priority)
  if(order==="Oldest") list.reverse()
  if(order==="Priority") list.sort((a,b)=>priorities.indexOf(a.priority)-priorities.indexOf(b.priority))
  if(order==="Name") list.sort((a,b)=>a.name.localeCompare(b.name))
  const nav = (Icon,label,action,active=false)=><button disabled={busy} title={label} aria-label={label} className={active?"active":""} onClick={action}><Icon/><span>{label}</span></button>
  const metrics = assets ?
    states.map((state,i)=>[state,data.assets.filter(a=>a.state===state).length,[Monitor,UserRound,Wrench,Archive][i]]) :
    [["All tickets",data.tickets.length,Ticket],["Open",open.filter(t=>t.status==="Open").length,Inbox],["In progress",open.filter(t=>t.status==="In progress").length,Clock],["Resolved",data.tickets.length-open.length,CheckCircle]]
  return <div className={compact?"shell compact":"shell"}>
    <nav>
      <div className="brand"><Brand/><span>VAY Desk</span></div>
      {nav(PanelLeft,compact?"Expand sidebar":"Collapse sidebar",()=>collapse(!compact))}
      {nav(Ticket,employee?"My tickets":"Tickets",()=>tab(false),!assets)}
      {!employee && nav(Monitor,"Assets",()=>tab(true),assets)}
      {account.role==="admin" && nav(UserPlus,"Add user",addUser)}
      <div className="spacer"/>
      {nav(dark?Sun:Moon,dark?"Light mode":"Dark mode",toggle)}
      {nav(LogOut,"Sign out",logout)}
    </nav>
    <main>
      <header>
        <div><small>VAY / SERVICE DESK</small><h1>{assets?"Asset inventory":employee?"My tickets":"Ticket overview"}</h1></div>
        <span className="profile">{account.username}<small>{account.role}</small></span>
        <button title="Refresh" aria-label="Refresh" disabled={busy} onClick={refresh}><RefreshCw/></button>
        {!edit && <button disabled={!loaded||busy} className="primary" onClick={()=>select({})}>+ {assets?"Register asset":"New ticket"}</button>}
      </header>
      {!edit && <>
        <section>{metrics.map(([label,n,Icon],i)=>
          <article key={label}><Icon style={{color:colors[i]}}/>{label}<strong>{loaded?n:"—"}</strong></article>)}</section>
        {loaded && <div className="charts">
          <Chart ring title={assets?"Asset condition":"Ticket status"} values={assets?states:statuses} records={assets?data.assets:data.tickets} field={assets?"state":"status"} onPick={v=>{find("");choose("");filterBy(v)}}/>
          {assets ? <Chart title="Assignment" values={["Assigned","Unassigned"]} records={data.assets.map(a=>({group:a.owner?"Assigned":"Unassigned"}))} field="group" onPick={v=>{filterBy("");find("");choose(v)}}/> :
            <Chart title="Ticket priority" values={priorities} records={data.tickets} field="priority" onPick={v=>{filterBy("");find("");choose(v)}}/>}
        </div>}
      </>}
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
        <div className="panel">
          <aside>
            <input aria-label="Search" placeholder={assets?"Search assets…":"Search tickets…"} value={search} onChange={e=>find(e.target.value)}/>
            {[[filter,filterBy,assets?states:statuses,"All states"],[priority,choose,assets?["Assigned","Unassigned"]:priorities,assets?"All assignments":"All priorities"],[order,sort,["Newest","Oldest",assets?"Name":"Priority"],"Sort"]].map(([value,set,items,label])=>
              <select key={label} aria-label={label} value={value} onChange={e=>set(e.target.value)}>
                {label!=="Sort" && <option value="">{label}</option>}
                {items.map(v=><option key={v}>{v}</option>)}
              </select>)}
            <button onClick={()=>tab(assets)}>Reset</button>
          </aside>
          <div className="row headings"><span>{assets?"Tag":"ID"}</span><span>{assets?"Device":"Subject"}</span><span>{assets?"Owner":"Technician"}</span><span>{assets?"Tickets":"Priority"}</span><span>Status</span></div>
          {list.map(r=><button key={r.id} className="row" onClick={()=>select(r)}>
            <span>{r.tag||"#"+r.id}</span>
            <span><strong>{r.name||r.title}</strong>{!assets && <small>{[r.requester,asset(r.asset_id)?.tag,r.created_at.slice(0,10)].filter(Boolean).join(" · ")}</small>}</span>
            <span>{r.owner||r.agent||"Unassigned"}</span>
            <span className={r.priority}>{assets?data.tickets.filter(t=>t.asset_id===r.id).length+" linked":r.priority}</span>
            <em data-state={r.state||r.status}>{r.state||r.status}</em>
          </button>)}
          {!list.length && <center>{!loaded?"Loading…":filter||priority||search?"No matching records":assets?"Register your first device to track its history.":"Create your first ticket to start the queue."}</center>}
          {loaded && <footer>{list.length} of {assets?data.assets.length:data.tickets.length} records</footer>}
        </div>
      </>}
    </main>
  </div>
}
createRoot(document.getElementById("root")).render(<App/>)
