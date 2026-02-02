try{var s=document.getElementById("jsStatus"); if(s) s.remove();}catch(e){}
// League UI Rebuild (no admin lock)
// Data is stored in localStorage only.

const STORAGE_KEY = "league_ui_rebuild_v1";

const $ = (sel, root=document)=>root.querySelector(sel);
const $$ = (sel, root=document)=>Array.from(root.querySelectorAll(sel));

function uid(){ return Math.random().toString(36).slice(2,10) + Math.random().toString(36).slice(2,8); }
function deepClone(x){ return JSON.parse(JSON.stringify(x)); }

function fileToDataUrl(file){
  return new Promise((resolve,reject)=>{
    const r = new FileReader();
    r.onload = ()=>resolve(r.result);
    r.onerror = ()=>reject(r.error);
    r.readAsDataURL(file);
  });
}

function loadState(){
  try{
    const raw = localStorage.getItem(STORAGE_KEY);
    if(!raw) return seedState();
    const st = JSON.parse(raw);
    if(!st || !st.leagues || !st.ui) return seedState();
    return st;
  }catch(e){
    return seedState();
  }
}

function saveState(){
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function seedState(){
  const leagueId = uid();
  const seasonId = uid();
  const divId = uid();
  return {
    ui:{ leagueId, seasonId, divId },
    leagues:[{
      id: leagueId,
      name: "同盟戦α",
      logoDataUrl: "",
      seasons:[{
        id: seasonId,
        number: 1,
        createdAt: Date.now(),
        completed: false,
        divisions:[{
          id: divId,
          name: "Div.1",
          logoDataUrl: "",
          teams: [] // ★初期は空
        }],
        matchesByDiv: {}, // future use
        snapshotsByDiv: {} // season end snapshots for history
      }]
    }]
  };
}

// UI state persistence (selected league/season/div)
function saveUI(){
  try{
    localStorage.setItem("uiState_rebuild", JSON.stringify(state.ui));
  }catch(e){}
}
function restoreUI(){
  try{
    const raw = localStorage.getItem("uiState_rebuild");
    if(!raw) return;
    const ui = JSON.parse(raw);
    if(ui && typeof ui==="object"){
      state.ui = Object.assign(state.ui || {}, ui);
    }
  }catch(e){}
}

let state = loadState();
restoreUI();

function getLeague(){ return state.leagues.find(l=>l.id===state.ui.leagueId) || state.leagues[0]; }
function getSeason(){
  const league = getLeague();
  return league.seasons.find(s=>s.id===state.ui.seasonId) || league.seasons[league.seasons.length-1];
}
function getDiv(){
  const season = getSeason();
  return season.divisions.find(d=>d.id===state.ui.divId) || season.divisions[0];
}
function setActiveSeasonByIndex(delta){
  const league = getLeague();
  const idx = league.seasons.findIndex(s=>s.id===state.ui.seasonId);
  const next = Math.max(0, Math.min(league.seasons.length-1, idx + delta));
  state.ui.seasonId = league.seasons[next].id;
  // adjust div
  const season = getSeason();
  if(!season.divisions.some(d=>d.id===state.ui.divId)){
    state.ui.divId = season.divisions[0]?.id || "";
  }
  saveState(); saveUI(); render();
}

function computeStandings(season, div){
  // For now, standings are computed from matchesByDiv if any; otherwise zeros
  const teams = div.teams || [];
  const base = new Map();
  for(const t of teams){
    base.set(t.id, { teamId:t.id, name:t.name, logoDataUrl:t.logoDataUrl||"", P:0,W:0,D:0,L:0,GF:0,GA:0,GD:0,PTS:0 });
  }
  const matches = (season.matchesByDiv && season.matchesByDiv[div.id]) ? season.matchesByDiv[div.id] : [];
  for(const m of matches){
    if(m.homeScore==null || m.awayScore==null) continue;
    const home = base.get(m.homeId); const away = base.get(m.awayId);
    if(!home || !away) continue;
    home.P++; away.P++;
    home.GF += m.homeScore; home.GA += m.awayScore;
    away.GF += m.awayScore; away.GA += m.homeScore;
    if(m.homeScore > m.awayScore){ home.W++; away.L++; home.PTS+=3; }
    else if(m.homeScore < m.awayScore){ away.W++; home.L++; away.PTS+=3; }
    else { home.D++; away.D++; home.PTS+=1; away.PTS+=1; }
  }
  const rows = Array.from(base.values()).map(r=>({ ...r, GD: r.GF - r.GA }));
  rows.sort((a,b)=>
    (b.PTS-a.PTS) || (b.GD-a.GD) || (b.GF-a.GF) || (a.name||"").localeCompare(b.name||"")
  );
  return rows;
}

function render(){
  const league = getLeague();
  const season = getSeason();
  const div = getDiv();

  // Header
  $("#leagueName").textContent = league.name || "League";
  $("#seasonLabel").textContent = `Season ${season.number}`;
  const logoEl = $("#leagueLogo");
  logoEl.innerHTML = "";
  if(league.logoDataUrl){
    const img=document.createElement("img");
    img.src = league.logoDataUrl;
    logoEl.appendChild(img);
  }else{
    const s=document.createElement("div"); s.className="flag"; s.textContent="🏳️";
    logoEl.appendChild(s);
  }

  // Season nav enable
  const idx = league.seasons.findIndex(s=>s.id===season.id);
  $("#btnSeasonPrev").disabled = idx<=0;
  $("#btnSeasonNext").disabled = idx>=league.seasons.length-1;

  // Div tabs
  const tabs = $("#divTabs");
  tabs.innerHTML = "";
  for(const d of season.divisions){
    const b=document.createElement("button");
    b.className = "tab" + (d.id===div.id ? " active":"");
    b.textContent = d.name;
    b.onclick = ()=>{
      state.ui.divId = d.id; saveState(); saveUI(); render();
    };
    tabs.appendChild(b);
  }

  // Standings table
  const body = $("#standingsBody");
  body.innerHTML = "";
  const rows = computeStandings(season, div);
  $("#emptyHint").style.display = (div.teams.length===0) ? "block" : "none";

  rows.forEach((r, i)=>{
    const t = div.teams.find(x=>x.id===r.teamId);
    const tr=document.createElement("tr");

    const tdRank=document.createElement("td");
    tdRank.textContent = String(i+1);
    tr.appendChild(tdRank);

    const tdTeam=document.createElement("td");
    tdTeam.className="col-team";
    const cell=document.createElement("div"); cell.className="teamCell";
    const badge=document.createElement("div"); badge.className="teamBadge";
    if(t?.logoDataUrl){
      const img=document.createElement("img"); img.src=t.logoDataUrl; badge.appendChild(img);
    }else{
      const f=document.createElement("div"); f.className="flag"; f.textContent="🏴";
      badge.appendChild(f);
    }
    const link=document.createElement("a"); link.href="javascript:void(0)"; link.className="teamLink";
    link.onclick=()=>openTeamModal(t.id);
    const name=document.createElement("div"); name.className="teamName"; name.textContent=t?.name||"";
    link.appendChild(name);
    cell.appendChild(badge);
    cell.appendChild(link);
    tdTeam.appendChild(cell);
    tr.appendChild(tdTeam);

    const cols = [r.P,r.W,r.D,r.L,r.GF,r.GA,r.GD,r.PTS];
    cols.forEach(v=>{
      const td=document.createElement("td"); td.textContent=String(v); tr.appendChild(td);
    });

    body.appendChild(tr);
  });

  saveUI();
}

function openModal(title, bodyNode, {onClose}={}){
  const root = $("#modalRoot");
  root.hidden = false;
  root.innerHTML = "";

  const modal = document.createElement("div");
  modal.className="modal";
  modal.innerHTML = `
    <div class="modalHeader">
      <div class="modalTitle">${title}</div>
      <button class="iconBtn" id="modalClose">×</button>
    </div>
    <div class="modalBody" id="modalBody"></div>
  `;
  root.appendChild(modal);

  $("#modalBody", modal).appendChild(bodyNode);

  const close = ()=>{
    root.hidden = true;
    root.innerHTML = "";
    onClose && onClose();
  };

  $("#modalClose", modal).onclick = close;
  root.onclick = (e)=>{ if(e.target===root) close(); };
  return { close, modal };
}

function confirmModal(message){
  return new Promise((resolve)=>{
    const body=document.createElement("div");
    body.innerHTML = `<div class="kbd">${String(message).replaceAll("\n","<br>")}</div>`;
    const footer=document.createElement("div");
    footer.className="modalFooter";
    const btnNo=document.createElement("button"); btnNo.className="btn btn--ghost"; btnNo.textContent="キャンセル";
    const btnYes=document.createElement("button"); btnYes.className="btn btnDanger"; btnYes.textContent="OK";
    footer.appendChild(btnNo); footer.appendChild(btnYes);
    body.appendChild(footer);
    const {close} = openModal("確認", body, {onClose:()=>resolve(false)});
    btnNo.onclick=()=>{ close(); resolve(false); };
    btnYes.onclick=()=>{ close(); resolve(true); };
  });
}

function openTeamModal(teamId){
  const league = getLeague();
  const season = getSeason();
  const div = getDiv();
  const team = div.teams.find(t=>t.id===teamId);
  if(!team) return;

  const body=document.createElement("div");

  body.innerHTML = `
    <div class="fieldRow">
      <div>
        <div class="label">クラブ</div>
        <div class="listItem" style="justify-content:flex-start">
          <div class="smallLogo" id="teamLogo"></div>
          <div class="listText" style="min-width:0">
            <div class="listPrimary">${escapeHtml(team.name)}</div>
            <div class="listSecondary">現在のリーグ: ${escapeHtml(league.name)}</div>
          </div>
        </div>
        <div style="margin-top:10px">
          <label class="btn btn--ghost" style="display:inline-block;cursor:pointer">
            ロゴ変更
            <input type="file" id="teamLogoFile" accept="image/*" style="display:none" />
          </label>
        </div>
      </div>
      <div>
        <div class="label">チーム名</div>
        <input class="input" id="teamName" value="${escapeAttr(team.name)}" />
      </div>
    </div>

    <div class="hr"></div>

    <div class="label">クラブ情報（コメント）</div>
    <textarea class="textarea" id="teamNote" placeholder="クラブ情報/メモ">${escapeHtml(team.note||"")}</textarea>

    <div class="hr"></div>

    <div class="label">シーズン別戦績（このDiv）</div>
    <table class="tableMini" id="histTable">
      <thead><tr>
        <th>Season</th><th>順位</th><th>勝点</th><th>試合</th><th>勝</th><th>分</th><th>負</th><th>得失</th>
      </tr></thead>
      <tbody></tbody>
    </table>

    <div class="modalFooter">
      <button class="btn btn--ghost" id="btnClose">閉じる</button>
      <button class="btn" id="btnSave">保存</button>
    </div>
  `;

  // logo render
  const logoBox = $("#teamLogo", body);
  logoBox.innerHTML = "";
  if(team.logoDataUrl){
    const img=document.createElement("img"); img.src=team.logoDataUrl; logoBox.appendChild(img);
  }else{
    const f=document.createElement("div"); f.className="flag"; f.textContent="🏴"; logoBox.appendChild(f);
  }

  // history render per division
  const tbody = $("#histTable tbody", body);
  tbody.innerHTML = "";
  for(const s of league.seasons){
    const snap = (s.snapshotsByDiv && s.snapshotsByDiv[div.id]) ? s.snapshotsByDiv[div.id] : null;
    if(!snap) continue;
    const row = snap.rows.find(r=>r.teamId===teamId);
    if(!row) continue;
    const tr=document.createElement("tr");
    tr.innerHTML = `
      <td>Season ${s.number}</td>
      <td>${row.rank}</td>
      <td>${row.PTS}</td>
      <td>${row.P}</td>
      <td>${row.W}</td>
      <td>${row.D}</td>
      <td>${row.L}</td>
      <td>${row.GF}-${row.GA}</td>
    `;
    tbody.appendChild(tr);
  }
  if(tbody.children.length===0){
    const tr=document.createElement("tr");
    tr.innerHTML = `<td colspan="8" style="color:rgba(255,255,255,.45)">まだ過去シーズンの戦績はありません（シーズン終了で記録されます）</td>`;
    tbody.appendChild(tr);
  }

  const {close} = openModal("クラブ", body);

  $("#btnClose", body).onclick = close;

  $("#teamLogoFile", body).onchange = async (e)=>{
    const f = e.target.files && e.target.files[0];
    if(!f) return;
    team.logoDataUrl = await fileToDataUrl(f);
    saveState(); render();
    // refresh preview
    logoBox.innerHTML = "";
    const img=document.createElement("img"); img.src=team.logoDataUrl; logoBox.appendChild(img);
  };

  $("#btnSave", body).onclick = ()=>{
    team.name = $("#teamName", body).value.trim() || team.name;
    team.note = $("#teamNote", body).value;
    saveState(); render();
    close();
  };
}

function openHistoryModal(){
  const league=getLeague();
  const season=getSeason();
  const body=document.createElement("div");

  const divOptions = season.divisions.map(d=>`<option value="${d.id}">${escapeHtml(d.name)}</option>`).join("");
  body.innerHTML = `
    <div class="label">ディビジョン</div>
    <select class="input" id="histDiv">${divOptions}</select>
    <div class="hr"></div>
    <div id="histWrap"></div>
    <div class="modalFooter">
      <button class="btn" id="btnClose">閉じる</button>
    </div>
  `;
  const renderHist = ()=>{
    const divId = $("#histDiv", body).value;
    const wrap = $("#histWrap", body);
    wrap.innerHTML = "";
    for(const s of league.seasons){
      const snap = (s.snapshotsByDiv && s.snapshotsByDiv[divId]) ? s.snapshotsByDiv[divId] : null;
      if(!snap) continue;
      const h=document.createElement("div");
      h.innerHTML = `<div class="label">Season ${s.number}</div>`;
      const table=document.createElement("table");
      table.className="tableMini";
      table.innerHTML = `
        <thead><tr>
          <th>順位</th><th>チーム</th><th>勝点</th><th>試合</th><th>勝</th><th>分</th><th>負</th><th>得失</th>
        </tr></thead>
        <tbody></tbody>
      `;
      const tb=$("tbody", table);
      snap.rows.forEach(r=>{
        const teamName = r.name;
        const tr=document.createElement("tr");
        tr.innerHTML = `<td>${r.rank}</td><td>${escapeHtml(teamName)}</td><td>${r.PTS}</td><td>${r.P}</td><td>${r.W}</td><td>${r.D}</td><td>${r.L}</td><td>${r.GF}-${r.GA}</td>`;
        tb.appendChild(tr);
      });
      wrap.appendChild(h);
      wrap.appendChild(table);
      wrap.appendChild(document.createElement("div")).className="hr";
    }
    if(wrap.innerHTML.trim()===""){
      wrap.innerHTML = `<div class="kbd">まだ戦績がありません。シーズン終了を押すと、現在の順位表が履歴に保存されます。</div>`;
    }
  };

  const {close} = openModal("戦績（歴代）", body);
  $("#btnClose", body).onclick=close;
  $("#histDiv", body).onchange = renderHist;
  renderHist();
}

function openManageModal(){
  const league=getLeague();
  const season=getSeason();

  const body=document.createElement("div");

  body.innerHTML = `
    <div class="label">リーグ名</div>
    <input class="input" id="leagueNameInput" value="${escapeAttr(league.name)}" />

    <div class="label" style="margin-top:10px">リーグロゴ</div>
    <div class="fieldRow">
      <div class="listItem" style="justify-content:flex-start">
        <div class="smallLogo" id="leagueLogoPrev"></div>
        <div class="listText"><div class="listPrimary">${escapeHtml(league.name)}</div><div class="listSecondary">画像を選択して変更</div></div>
      </div>
      <div>
        <label class="btn btn--ghost" style="display:inline-block;cursor:pointer">
          ファイルを選択
          <input type="file" id="leagueLogoFile" accept="image/*" style="display:none" />
        </label>
      </div>
    </div>

    <div class="hr"></div>

    <div class="label">ディビジョン</div>
    <div class="list" id="divList"></div>
    <button class="btn btn--ghost" id="btnAddDiv">＋ ディビジョン追加</button>

    <div class="hr"></div>

    <div class="label">チーム（選択中ディビジョン）</div>
    <div class="kbd" id="teamHint"></div>
    <div class="list" id="teamList"></div>
    <button class="btn btn--ghost" id="btnAddTeam">＋ チーム追加</button>

    <div class="modalFooter">
      <button class="btn btn--ghost" id="btnClose">閉じる</button>
      <button class="btn" id="btnSave">保存</button>
    </div>
  `;

  // league logo preview
  const prev=$("#leagueLogoPrev", body);
  prev.innerHTML="";
  if(league.logoDataUrl){
    const img=document.createElement("img"); img.src=league.logoDataUrl; prev.appendChild(img);
  }else{
    const f=document.createElement("div"); f.className="flag"; f.textContent="🏳️"; prev.appendChild(f);
  }
  $("#leagueLogoFile", body).onchange = async (e)=>{
    const f = e.target.files && e.target.files[0];
    if(!f) return;
    league.logoDataUrl = await fileToDataUrl(f);
    saveState(); render();
    prev.innerHTML=""; const img=document.createElement("img"); img.src=league.logoDataUrl; prev.appendChild(img);
  };

  const {close} = openModal("管理", body);

  const renderDivList = ()=>{
    const list=$("#divList", body);
    list.innerHTML="";
    season.divisions.forEach(d=>{
      const item=document.createElement("div");
      item.className="listItem";
      item.dataset.divId=d.id;
      item.innerHTML=`
        <div class="listLeft">
          <div class="smallLogo">${d.logoDataUrl?`<img src="${d.logoDataUrl}">`:`<div class="flag">🏁</div>`}</div>
          <div class="listText">
            <div class="listPrimary">${escapeHtml(d.name)}</div>
            <div class="listSecondary">${d.teams.length} チーム</div>
          </div>
        </div>
        <div class="actions">
          <button class="btn btn--ghost" data-action="divEdit">編集</button>
          <button class="btn btnDanger" data-action="divDelete">削除</button>
        </div>
      `;
      list.appendChild(item);
    });
  };

  const renderTeamList = ()=>{
    const div=getDiv();
    $("#teamHint", body).textContent = `${div.name} / ${div.teams.length}チーム`;
    const list=$("#teamList", body);
    list.innerHTML="";
    div.teams.forEach(t=>{
      const item=document.createElement("div");
      item.className="listItem";
      item.dataset.teamId=t.id;
      item.innerHTML=`
        <div class="listLeft">
          <div class="smallLogo">${t.logoDataUrl?`<img src="${t.logoDataUrl}">`:`<div class="flag">🏴</div>`}</div>
          <div class="listText">
            <div class="listPrimary">${escapeHtml(t.name)}</div>
            <div class="listSecondary">${escapeHtml((t.note||"").slice(0,30))}</div>
          </div>
        </div>
        <div class="actions">
          <button class="btn btn--ghost" data-action="teamEdit">編集</button>
          <button class="btn btnDanger" data-action="teamDelete">削除</button>
        </div>
      `;
      list.appendChild(item);
    });
  };

  renderDivList();
  renderTeamList();

  // Event delegation for lists (no more broken bindings)
  $("#divList", body).onclick = async (e)=>{
    const btn = e.target.closest("button");
    if(!btn) return;
    const row = e.target.closest(".listItem");
    if(!row) return;
    const divId = row.dataset.divId;
    const action = btn.dataset.action;
    const d = season.divisions.find(x=>x.id===divId);
    if(!d) return;

    if(action==="divEdit"){
      openDivisionEditModal(d, ()=>{
        saveState(); renderDivList(); render(); renderTeamList();
      });
    }
    if(action==="divDelete"){
      const ok = await confirmModal(`ディビジョン「${d.name}」を削除します。\nチームも一緒に削除されます。`);
      if(!ok) return;
      season.divisions = season.divisions.filter(x=>x.id!==divId);
      if(season.divisions.length===0){
        // keep at least one division
        season.divisions.push({id:uid(), name:"Div.1", logoDataUrl:"", teams:[]});
      }
      // adjust active div
      if(state.ui.divId===divId){
        state.ui.divId = season.divisions[0].id;
      }
      saveState(); render(); renderDivList(); renderTeamList();
    }
  };

  $("#teamList", body).onclick = async (e)=>{
    const btn = e.target.closest("button");
    if(!btn) return;
    const row = e.target.closest(".listItem");
    if(!row) return;
    const teamId = row.dataset.teamId;
    const action = btn.dataset.action;
    const div=getDiv();
    const t = div.teams.find(x=>x.id===teamId);
    if(!t) return;

    if(action==="teamEdit"){
      openTeamEditModal(t, ()=>{
        saveState(); renderTeamList(); render();
      });
    }
    if(action==="teamDelete"){
      const ok = await confirmModal(`チーム「${t.name}」を削除します。`);
      if(!ok) return;
      div.teams = div.teams.filter(x=>x.id!==teamId);
      saveState(); renderTeamList(); render();
    }
  };

  $("#btnAddDiv", body).onclick = ()=>{
    const newDiv = { id: uid(), name: `Div.${season.divisions.length+1}`, logoDataUrl:"", teams:[] };
    season.divisions.push(newDiv);
    state.ui.divId = newDiv.id;
    saveState(); render(); renderDivList(); renderTeamList();
  };

  $("#btnAddTeam", body).onclick = ()=>{
    const div=getDiv();
    const name = `Team${div.teams.length+1}`;
    div.teams.push({ id: uid(), name, logoDataUrl:"", note:"" });
    saveState(); renderTeamList(); render();
  };

  $("#btnSave", body).onclick = ()=>{
    league.name = $("#leagueNameInput", body).value.trim() || league.name;
    saveState(); render();
    close();
  };
  $("#btnClose", body).onclick = close;
}

function openDivisionEditModal(div, onSaved){
  const body=document.createElement("div");
  body.innerHTML = `
    <div class="label">ディビジョン名</div>
    <input class="input" id="divName" value="${escapeAttr(div.name)}" />
    <div class="label" style="margin-top:10px">ディビジョンエンブレム</div>
    <div class="fieldRow">
      <div class="listItem" style="justify-content:flex-start">
        <div class="smallLogo" id="divLogoPrev"></div>
        <div class="listText"><div class="listPrimary">${escapeHtml(div.name)}</div><div class="listSecondary">画像を選択して変更</div></div>
      </div>
      <div>
        <label class="btn btn--ghost" style="display:inline-block;cursor:pointer">
          ファイルを選択
          <input type="file" id="divLogoFile" accept="image/*" style="display:none" />
        </label>
      </div>
    </div>

    <div class="modalFooter">
      <button class="btn btn--ghost" id="btnClose">閉じる</button>
      <button class="btn" id="btnSave">保存</button>
    </div>
  `;
  const prev=$("#divLogoPrev", body);
  prev.innerHTML="";
  if(div.logoDataUrl){ const img=document.createElement("img"); img.src=div.logoDataUrl; prev.appendChild(img); }
  else { const f=document.createElement("div"); f.className="flag"; f.textContent="🏁"; prev.appendChild(f); }

  $("#divLogoFile", body).onchange = async (e)=>{
    const f = e.target.files && e.target.files[0];
    if(!f) return;
    div.logoDataUrl = await fileToDataUrl(f);
    saveState(); render();
    prev.innerHTML=""; const img=document.createElement("img"); img.src=div.logoDataUrl; prev.appendChild(img);
  };

  const {close} = openModal("ディビジョン編集", body);
  $("#btnClose", body).onclick = close;
  $("#btnSave", body).onclick = ()=>{
    div.name = $("#divName", body).value.trim() || div.name;
    saveState(); render();
    close();
    onSaved && onSaved();
  };
}

function openTeamEditModal(team, onSaved){
  const body=document.createElement("div");
  body.innerHTML = `
    <div class="label">チーム名</div>
    <input class="input" id="teamName" value="${escapeAttr(team.name)}" />
    <div class="label" style="margin-top:10px">チームロゴ</div>
    <div class="fieldRow">
      <div class="listItem" style="justify-content:flex-start">
        <div class="smallLogo" id="teamLogoPrev"></div>
        <div class="listText"><div class="listPrimary">${escapeHtml(team.name)}</div><div class="listSecondary">画像を選択して変更</div></div>
      </div>
      <div>
        <label class="btn btn--ghost" style="display:inline-block;cursor:pointer">
          ファイルを選択
          <input type="file" id="teamLogoFile" accept="image/*" style="display:none" />
        </label>
      </div>
    </div>

    <div class="label" style="margin-top:10px">コメント</div>
    <textarea class="textarea" id="teamNote" placeholder="クラブ情報/メモ">${escapeHtml(team.note||"")}</textarea>

    <div class="modalFooter">
      <button class="btn btn--ghost" id="btnClose">閉じる</button>
      <button class="btn" id="btnSave">保存</button>
    </div>
  `;
  const prev=$("#teamLogoPrev", body);
  prev.innerHTML="";
  if(team.logoDataUrl){ const img=document.createElement("img"); img.src=team.logoDataUrl; prev.appendChild(img); }
  else { const f=document.createElement("div"); f.className="flag"; f.textContent="🏴"; prev.appendChild(f); }

  $("#teamLogoFile", body).onchange = async (e)=>{
    const f = e.target.files && e.target.files[0];
    if(!f) return;
    team.logoDataUrl = await fileToDataUrl(f);
    saveState(); render();
    prev.innerHTML=""; const img=document.createElement("img"); img.src=team.logoDataUrl; prev.appendChild(img);
  };

  const {close} = openModal("チーム編集", body);
  $("#btnClose", body).onclick = close;
  $("#btnSave", body).onclick = ()=>{
    team.name = $("#teamName", body).value.trim() || team.name;
    team.note = $("#teamNote", body).value;
    saveState(); render();
    close();
    onSaved && onSaved();
  };
}

function seasonEnd(){
  const league=getLeague();
  const season=getSeason();
  // snapshot standings for each division
  season.snapshotsByDiv = season.snapshotsByDiv || {};
  for(const d of season.divisions){
    const rows = computeStandings(season, d);
    season.snapshotsByDiv[d.id] = {
      at: Date.now(),
      rows: rows.map((r, idx)=>({
        teamId:r.teamId,
        name:r.name,
        rank: idx+1,
        P:r.P,W:r.W,D:r.D,L:r.L,GF:r.GF,GA:r.GA,PTS:r.PTS
      }))
    };
  }
  season.completed = true;
  saveState(); render();
}

function newSeason(){
  const league=getLeague();
  const current=getSeason();

  const nextNum = Math.max(...league.seasons.map(s=>s.number||1)) + 1;
  const copyDivs = deepClone(current.divisions);

  const season = {
    id: uid(),
    number: nextNum,
    createdAt: Date.now(),
    completed: false,
    divisions: copyDivs,
    matchesByDiv: {},
    snapshotsByDiv: {}
  };
  league.seasons.push(season);
  state.ui.seasonId = season.id;
  state.ui.divId = season.divisions[0]?.id || "";
  saveState(); saveUI(); render();
}

// helpers
function escapeHtml(str){
  return String(str ?? "")
    .replaceAll("&","&amp;").replaceAll("<","&lt;")
    .replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
}
function escapeAttr(str){ return escapeHtml(str).replaceAll("\n"," "); }

// Buttons
$("#btnSeasonPrev").onclick = ()=>setActiveSeasonByIndex(-1);
$("#btnSeasonNext").onclick = ()=>setActiveSeasonByIndex(1);
$("#btnManage").onclick = openManageModal;
$("#btnHistory").onclick = openHistoryModal;

$("#btnSeasonEnd").onclick = async ()=>{
  const ok = await confirmModal("このシーズンの順位表を履歴に保存します。\n（あとから戦績（歴代）で確認できます）");
  if(!ok) return;
  seasonEnd();
};

$("#btnSeasonNew").onclick = async ()=>{
  const ok = await confirmModal("新しいシーズンを作成します。\nチーム・ディビジョン構成を引き継ぎます。");
  if(!ok) return;
  newSeason();
};

render();
