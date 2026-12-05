'use strict';
const $=id=>document.getElementById(id);
let account,functions,user,state,busy=false,photoData=null;
const blobs=new Map();
function notice(message,error=false){$('message').hidden=false;$('message').classList.toggle('error',error);$('message').textContent=message;}
async function api(path,body){
  const execution=await functions.createExecution({
    functionId:window.CHRISTMAS_CONFIG.functionId,
    body:JSON.stringify({action:path,data:body??{}}),async:false
  });
  if(execution.status!=='completed')throw new Error('雲端函式尚未完成，請更新狀態確認；必要時再重試。');
  let data;try{data=JSON.parse(execution.responseBody);}catch{throw new Error('雲端函式回應不正確，請管理員檢查部署。');}
  if(execution.responseStatusCode>=400||data.error){const error=new Error(data.error||'操作失敗');error.status=execution.responseStatusCode;throw error;}return data;
}
async function action(fn){if(busy)return;busy=true;document.body.setAttribute('aria-busy','true');try{await fn();}catch(error){notice(error.message||'操作失敗，請稍後再試',true);}finally{busy=false;document.body.removeAttribute('aria-busy');}}
let imageGeneration=0;
const pendingImages=new Map();
function clearImages(){imageGeneration++;for(const url of blobs.values())URL.revokeObjectURL(url);blobs.clear();pendingImages.clear();}
async function loadPhoto(img,path){
  const generation=imageGeneration;
  try{
    if(!blobs.has(path)&&!pendingImages.has(path)){
      const pending=(async()=>{
        const result=await api(path);const blob=await (await fetch(result.image)).blob();if(generation!==imageGeneration)return null;
        const url=URL.createObjectURL(blob);blobs.set(path,url);return url;
      })();
      pendingImages.set(path,pending);
      pending.finally(()=>{if(pendingImages.get(path)===pending)pendingImages.delete(path);}).catch(()=>{});
    }
    const url=blobs.get(path)||await pendingImages.get(path);if(url&&generation===imageGeneration)img.src=url;
  }catch{img.alt='照片載入失敗，請按更新狀態重試';}
}
function image(gift,className=''){const img=document.createElement('img');img.alt='包裝好的匿名禮物照片';img.className=className;loadPhoto(img,gift.image);return img;}
function splitMission(value){const raw=String(value??'');const match=raw.match(/^【密令標題】([^\r\n]+)\r?\n([\s\S]*)$/);return match?{title:match[1],content:match[2]}:{title:'',content:raw};}
function node(tag,text,className){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(className)e.className=className;return e;}
function card(gift,{admin=false}={}){
  const article=node('article',undefined,'card');const fileTag=node('div','CLASSIFIED FILE / '+gift.id.slice(-4).toUpperCase(),'giftFileTag');article.append(fileTag,image(gift));const body=node('div',undefined,'cardBody');
  if(admin)body.append(node('p',`提供者：${gift.owner}`, 'small'));
  const chips=node('div',undefined,'chips');gift.hints.forEach(h=>chips.append(node('span',h,'chip')));body.append(chips);
  if(!admin){const button=node('button',gift.isOwn?'本人提交 · 不可選取':state.choice?(state.choice.giftId===gift.id?'目標已鎖定 · 密令已接收':'已接收其他目標'):'選定目標 · 確認接收');button.disabled=gift.isOwn||!!state.choice;button.addEventListener('click',()=>confirmGift(gift.id));body.append(button);}
  article.append(body);return article;
}
function view(admin){$('adminView').hidden=!admin;$('memberView').hidden=admin;$('adminTab').classList.toggle('quiet',!admin);$('memberTab').classList.toggle('quiet',admin);}
function render(fillForms=false){
  $('login').hidden=true;$('game').hidden=false;$('session').hidden=false;
  $('who').textContent=`${user.name||'活動成員'}${state.isAdmin?' · 管理員':''}`;
  const phase=state.phase,prepare=phase==='prepare',published=phase==='published';
  // Reveal each dossier only after this member finishes its prerequisite.
  const confirmed=!!state.draw&&(state.drawConfirmed??true);
  const stage=state.choice||confirmed?2:state.ownGift?1:0;
  const secondAccepted=stage>=2||(window.Prologue?.hasSecondInstruction(user.$id)??true);
  $('drawTaskPanel').hidden=stage<1||!secondAccepted;
  $('replayChapterTwo').hidden=!state.ownGift;
  const thirdAccepted=!!state.choice||(window.Prologue?.hasThirdInstruction?.(user.$id)??true);
  $('giftGallery').hidden=stage<2||!thirdAccepted;
  $('replayChapterThree').hidden=!confirmed;
  $('phaseText').textContent=stage===0?'第一項指令｜準備包裝完成的禮物，上傳照片並留下三個提示詞。':stage===1?(prepare?'情報已提交｜下一項指令已送達，等待指揮官開放密令抽取。':'第二項指令｜抽取禮物專屬密令，確認後將編號貼在自己的禮物上。'):published?'匿名情報已解封｜選定禮物並確認接收，揭曉你的秘密任務。':'密令已配發｜保持身分隱密，等待指揮官公開匿名情報。';
  ['step1','step2','step3'].forEach((id,i)=>{const visibleStage=stage===1&&!secondAccepted?0:stage===2&&!thirdAccepted?1:stage;$(id).hidden=i>visibleStage;$(id).classList.toggle('active',i===visibleStage);});
  $('ownPreview').replaceChildren();if(state.ownGift)$('ownPreview').append(image(state.ownGift,'ownImage'));
  for(const input of $('giftForm').elements)input.disabled=!prepare;
  $('giftNote').textContent=prepare?'完成上方資料填寫後，請按「提交」儲存。':'密令抽取已開放，禮物情報已封存，不能再修改。';
  if(fillForms&&state.ownGift)state.ownGift.hints.forEach((h,i)=>$(`hint${i+1}`).value=h);
  const pending=phase==='drawing'&&!!state.draw&&!confirmed;
  $('drawStatus').textContent=state.draw?`密令 ${formatDraw(state.draw)}${formatStars(state.drawStars)}`:'密令尚未配發';
  $('drawButton').hidden=!!state.draw;
  $('drawButton').disabled=phase!=='drawing'||!!state.draw||!state.ownGift;
  $('rerollDraw').hidden=!pending||!state.rerollEligible;
  $('rerollDraw').disabled=!state.canReroll;
  $('confirmDraw').hidden=!pending;
  $('drawNote').hidden=!state.draw;
  $('drawNote').textContent=confirmed?'請將此編號貼到自己帶來的禮物上。':state.rerollEligible&&!state.canReroll?'這是最後一個號碼，請確認你的密令編號。':'確認後即可把此編號貼在禮物上。';
  $('galleryTitle').textContent=published?(state.choice?'匿名禮物情報庫':'選一份禮物，接下秘密任務。'):'匿名禮物，等待公開。';
  $('galleryNote').textContent=published?(state.choice?'你已鎖定禮物。仍可瀏覽照片與提示詞，但無法更換選擇。':'根據照片與三個提示詞，挑選你喜歡的禮物。不能選自己的禮物；確認鎖定後，才會揭曉任務，且不能更換。'):'禮物情報尚未公開。等指揮官開放後，就能查看大家的照片與三個提示詞，挑選你喜歡的禮物。';
  $('gifts').replaceChildren(...state.gifts.map(g=>card(g)));
  const fourthAccepted=window.Prologue?.hasFourthInstruction?.(user.$id)??true;
  $('replayChapterFour').hidden=!state.choice;
  $('locked').hidden=!state.choice||!fourthAccepted;
  if(state.choice&&fourthAccepted){$('missionNumber').textContent=`密令 ${formatDraw(state.choice.number)}${formatStars(state.choice.stars)} / 行動內容`;const mission=splitMission(state.choice.content);$('missionTitle').textContent=mission.title;$('missionTitle').hidden=!mission.title;$('missionContent').textContent=mission.content;$('lockedGift').replaceChildren(card(state.gifts.find(g=>g.id===state.choice.giftId)));}
  if(!state.choice||!fourthAccepted){$('missionTitle').hidden=true;$('missionTitle').textContent='';$('missionNumber').textContent='';$('missionContent').textContent='';$('lockedGift').replaceChildren();}
  $('adminTab').hidden=!state.isAdmin;
  window.Prologue?.update(user,state,()=>render(false));
  if(!state.isAdmin){$('adminView').hidden=true;return;}
  const a=state.admin,submitted=a.members.filter(m=>m.giftId).length,drawn=a.members.filter(m=>m.draw&&(m.drawConfirmed??true)).length,locked=a.members.filter(m=>m.choice).length;
  $('counts').replaceChildren(...[`成員 ${a.members.length}/12`,`禮物 ${submitted}/12`,`編號已確認 ${drawn}/12`,`鎖定 ${locked}/12`].map(t=>node('span',t)));
  $('openDraw').disabled=!prepare||a.members.length!==12||submitted!==12||a.tasks.length!==12;
  $('publish').disabled=phase!=='drawing'||drawn!==12;
  if(!$('taskInputs').children.length){for(let i=1;i<=12;i++){
    const group=node('div',undefined,'task-editor'),heading=node('h3',`密令 ${String(i).padStart(2,'0')}`),titleLabel=node('label','密令標題'),title=node('input'),contentLabel=node('label','任務內容'),area=node('textarea');
    title.id=`taskTitle${i}`;title.type='text';title.maxLength=80;title.required=true;title.placeholder='例如：尋找聖誕小精靈';
    area.id=`task${i}`;area.required=true;area.maxLength=2000;titleLabel.append(title);contentLabel.append(area);group.append(heading,titleLabel,contentLabel);$('taskInputs').append(group);
  }}
  for(let i=1;i<=12;i++){const field=$(`task${i}`),title=$(`taskTitle${i}`);field.disabled=title.disabled=!prepare;if(fillForms||!prepare){const mission=splitMission(a.tasks.find(t=>t.number===i)?.content);title.value=mission.title;field.value=mission.content;}}$('saveTasks').disabled=!prepare;
  const giftMap=new Map(a.gifts.map((g,i)=>[g.id,`禮物 ${i+1}（${g.owner}）`]));
  renderAssignmentRows(a, giftMap, prepare);
  $('adminGifts').replaceChildren(...a.gifts.map(g=>card(g,{admin:true})));
}
function formatStars(stars){return Number.isInteger(stars)&&stars>=1&&stars<=5?` · ${'★'.repeat(stars)}${'☆'.repeat(5-stars)}（${stars} 星）`:'';}
function formatDraw(number){return String(number).padStart(2,'0');}
function renderAssignmentRows(adminState, giftMap, prepare){
  $('reserveControls').hidden=!prepare;
  $('reserveHeader').hidden=!prepare;
  $('saveReservations').disabled=adminState.tasks.length!==12;
  const rows=adminState.members.map(member=>{
    const row=node('tr');
    const label=member.account?`${member.label||member.id}（${member.account}）`:member.label||member.id;
    const status=member.draw?`密令 ${formatDraw(member.draw)} · ${(member.drawConfirmed??true)?'已確認':'待確認'}`:
      member.reserved?`預留 ${formatDraw(member.reserved)} · 未抽取`:'未抽取';
    row.append(node('td',label),node('td',member.giftId?'已登錄':'未登錄'),node('td',status+formatStars(member.drawStars)));
    const taskCell=node('td','—');
    const content=member.missionContent??(!member.draw&&member.reserved?adminState.tasks.find(t=>t.number===member.reserved)?.content:null);
    if(content){
      const mission=splitMission(content);
      const details=node('details');
      details.append(node('summary',mission.title||'查看任務內容'),node('p',mission.content,'assignment-content'));
      taskCell.replaceChildren(details);
    }
    row.append(taskCell);
    if(prepare){
      const cell=node('td');
      const select=node('select');
      select.dataset.owner=member.id;
      select.setAttribute('aria-label',`${label}的指定密令`);
      select.disabled=!member.giftId||adminState.tasks.length!==12;
      select.append(new Option('隨機抽取',''));
      for(const task of adminState.tasks){
        const title=splitMission(task.content).title;
        select.append(new Option(`${formatDraw(task.number)}${title?` · ${title}`:''}`,task.number));
      }
      select.value=member.reserved??'';
      cell.append(select);
      row.append(cell);
    }
    row.append(node('td',member.choice?giftMap.get(member.choice):'未鎖定'));
    return row;
  });
  $('members').replaceChildren(...rows);
}
async function refresh(fill=false){state=await api('state');render(fill);}
async function confirmGift(giftId){
  if(busy||state.choice)return;
  const dialog=$('confirmLock');dialog.returnValue='';dialog.showModal();
  dialog.addEventListener('close',()=>{if(dialog.returnValue==='lock')action(async()=>{await api('lock',{giftId});await refresh();notice('交接目標已確認。你的機密來信，已送達。');});},{once:true});
}
$('memberTab').addEventListener('click',()=>view(false));$('adminTab').addEventListener('click',()=>view(true));
$('refresh').addEventListener('click',()=>action(async()=>{clearImages();if(!state)await enterActivity();else await refresh();notice('情報同步完成。');}));
function showAuth(register){
  if(busy)return;
  $('loginForm').hidden=register;$('registerForm').hidden=!register;
  $('loginTab').classList.toggle('quiet',register);$('registerTab').classList.toggle('quiet',!register);
  $('loginTab').setAttribute('aria-pressed',String(!register));$('registerTab').setAttribute('aria-pressed',String(register));
  $('password').value='';$('registerPassword').value='';$('registerConfirm').value='';
}
$('loginTab').addEventListener('click',()=>showAuth(false));$('registerTab').addEventListener('click',()=>showAuth(true));
function validUsername(value){if(!/^[A-Za-z0-9_-]{3,20}$/.test(value))throw new Error('請輸入 3–20 位英文、數字、_ 或 - 的帳號');}
function clearPasswords(){for(const id of ['password','registerPassword','registerConfirm'])$(id).value='';}
async function enterActivity(fill=true){
  await api('join',{});await refresh(fill);clearPasswords();window.AgentFX?.access();
}
function showSignedInRecovery(){
  $('login').hidden=false;$('game').hidden=true;$('session').hidden=false;
  $('who').textContent=user?.name||'目前登入的帳號';
}
$('loginForm').addEventListener('submit',e=>{e.preventDefault();action(async()=>{
  const name=$('username').value.trim();validUsername(name);const email=`${name.toLowerCase()}@christmas.example`;
  try{await account.createEmailPasswordSession({email,password:$('password').value});}
  catch(error){
    const existing=await account.get().catch(()=>null);
    if(!existing||existing.email?.toLowerCase()!==email)throw new Error(existing?'請先登出目前的帳號，再登入另一個帳號。':'登入失敗，請確認帳號密碼。');
  }
  user=await account.get();
  try{await enterActivity();$('message').hidden=true;}catch(error){showSignedInRecovery();clearPasswords();throw error;}
});});
$('registerForm').addEventListener('submit',e=>{e.preventDefault();action(async()=>{
  const name=$('registerUsername').value.trim();validUsername(name);
  const nickname=$('registerName').value.trim(),password=$('registerPassword').value;
  if(!nickname||nickname.length>30)throw new Error('請填寫 1–30 字的姓名或暱稱');
  if(password.length<8||password.length>256)throw new Error('密碼需為 8–256 個字元');
  if(password!==$('registerConfirm').value)throw new Error('兩次密碼不同，請重新確認');
  const email=`${name.toLowerCase()}@christmas.example`;
  let created=false;
  try{
    const active=await account.get().catch(()=>null);
    if(active){user=active;showSignedInRecovery();throw new Error('目前已有登入的帳號，請先登出再建立新帳號。');}
    await account.create({userId:Appwrite.ID.unique(),email,password,name:nickname});created=true;
    await account.createEmailPasswordSession({email,password});user=await account.get();
    await enterActivity();notice('特務檔案建立完成。歡迎加入行動，請提交你的禮物情報。');
  }catch(error){
    if(created){
      clearPasswords();$('username').value=name;
      if(user)showSignedInRecovery();
      throw new Error(`帳號已建立。${error.message} 若尚未加入，之後請用剛設定的帳號密碼登入重試，不必重新註冊。`);
    }
    if(error.code===409)throw new Error('這個帳號已被使用，請換一個帳號，或切換「登入」。');
    if(error.type==='user_count_exceeded'||error.type==='user_limit_exceeded')throw new Error('註冊名額已滿，請聯絡管理員。');
    if(error.code===429)throw new Error('註冊操作太頻繁，請稍後再試。');
    throw error;
  }finally{if(created)clearPasswords();}
});});
$('logout').addEventListener('click',()=>action(async()=>{await account.deleteSession({sessionId:'current'});user=null;state=null;photoData=null;clearImages();location.assign('./');}));
$('photo').addEventListener('change',()=>action(async()=>{
  photoData=null;const file=$('photo').files[0];if(!file)return;
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>12*1024*1024){$('photo').value='';throw new Error('請選擇 12 MB 以下的 JPG、PNG 或 WebP 照片');}
  const bitmap=await createImageBitmap(file);try{
    const scale=Math.min(1,1200/Math.max(bitmap.width,bitmap.height));const canvas=document.createElement('canvas');canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    for(const quality of [.85,.75,.65,.5]){photoData=canvas.toDataURL('image/jpeg',quality);if(photoData.length<=790000)break;}
    if(photoData.length>790000){photoData=null;throw new Error('照片壓縮後仍過大，請換一張較小的照片');}
    $('ownPreview').replaceChildren();const preview=node('img');preview.src=photoData;preview.alt='尚未儲存的禮物照片預覽';preview.className='ownImage';$('ownPreview').append(preview);notice('照片已準備好，請填寫提示詞並按儲存。');
  }finally{bitmap.close();}
}));
$('giftForm').addEventListener('submit',e=>{e.preventDefault();action(async()=>{
  if(!photoData&&!state.ownGift)throw new Error('請先選擇包裝好的禮物照片');
  await api('gift',{...(photoData?{image:photoData}:{}),hints:[1,2,3].map(i=>$(`hint${i}`).value.trim())});photoData=null;$('photo').value='';clearImages();await refresh();notice('情報提交成功。影像與三個線索已封存。');
});});
$('drawButton').addEventListener('click',()=>action(async()=>{await api('draw',{});await refresh();notice('密令抽取完成。請保守祕密，內容持續封存。');window.AgentFX?.reveal('MISSION ASSIGNED','密令配發完畢 · 內容保持機密');}));
async function changeDraw(actionName){
  const result=await api(actionName,{version:state.drawVersion});
  await refresh();
  if(result.status==='last')notice('這是最後一個號碼，請確認你的密令編號。');
  else if(result.status==='stale')notice('密令狀態已更新，請查看目前的編號。');
  else if(result.status==='confirmed')notice(`密令 ${formatDraw(state.draw)} 已確認，請貼到禮物上。`);
  else notice(`已換成密令 ${formatDraw(state.draw)}，請確認最終編號。`);
}
$('rerollDraw').addEventListener('click',()=>action(()=>changeDraw('draw/reroll')));
$('confirmDraw').addEventListener('click',()=>action(()=>changeDraw('draw/confirm')));
$('saveReservations').addEventListener('click',()=>action(async()=>{
  const reservations=Object.fromEntries([...$('members').querySelectorAll('select[data-owner]')]
    .filter(select=>!select.disabled&&select.value)
    .map(select=>[select.dataset.owner,Number(select.value)]));
  await api('admin/reservations',{reservations});
  await refresh();
  notice('指定首抽密令已儲存。');
}));
$('tasksForm').addEventListener('submit',e=>{e.preventDefault();action(async()=>{await api('admin/tasks',{tasks:Array.from({length:12},(_,i)=>{const title=$(`taskTitle${i+1}`).value.trim(),content=$(`task${i+1}`).value.trim();if(!title||!content)throw new Error(`請填寫密令 ${i+1} 的標題與內容`);const packed=`【密令標題】${title}\n${content}`;if(packed.length>2000)throw new Error(`密令 ${i+1} 標題與內容合計過長（含格式上限 2000 字元）`);return packed;})});await refresh();notice('十二道密令已封存，等待指揮官下達抽取指令。');});});
$('openDraw').addEventListener('click',()=>{if(confirm('確定開放抽任務？開放後，禮物資料與任務內容將不能修改。'))action(async()=>{await api('admin/open',{});await refresh();notice('指令已下達，特務可以開始抽取密令。');});});
$('publish').addEventListener('click',()=>{if(confirm('確定公開全部禮物的照片與提示詞，並開放鎖定選擇？'))action(async()=>{await api('admin/publish',{});await refresh();notice('封鎖已解除，匿名情報庫開放查閱。');});});
async function init(){
  try{
    const config=window.CHRISTMAS_CONFIG;
    if(!config?.endpoint||!config.project||!config.functionId)throw new Error('請先完成 config.js 的 Appwrite 設定');
    if(!window.Appwrite)throw new Error('登入元件載入失敗，請確認網路後重新整理');
    const client=new Appwrite.Client().setEndpoint(config.endpoint).setProject(config.project);
    account=new Appwrite.Account(client);functions=new Appwrite.Functions(client);
    user=await account.get().catch(()=>null);
    if(user){try{await enterActivity();if(location.pathname.endsWith('/admin.html')&&state.isAdmin)view(true);}catch(error){showSignedInRecovery();throw error;}}
  }catch(error){notice(error.message,true);}
}
init();

// Simulations operate on a private copy of the editor and never call the API.
const testStars=[2,4,3,3,5,4,5,3,1,4,2,3];
const testNumbers=Array.from({length:12},(_,i)=>i+1);
let simulation=null;

function readTestMission(number){
  return {title:$(`taskTitle${number}`).value.trim(),content:$(`task${number}`).value.trim()};
}
function previewStars(number){
  return state.admin.tasks.find(task=>task.number===number)?.stars??numberStars(number);
}
function numberStars(number){
  return state.admin.numberStars?.[number-1]??testStars[number-1];
}
function selectedTestReservation(){
  return simulation.reservedByOwner.get($('testRole').value);
}
function showTestMission(number,mission=readTestMission(number),stars=previewStars(number)){
  if(!state?.isAdmin)return;
  $('testSealed').hidden=true;
  $('testNumber').textContent=`密令 ${formatDraw(number)}${formatStars(stars)} / 行動內容`;
  $('testTitle').textContent=mission.title;
  $('testTitle').hidden=!mission.title;
  $('testContent').textContent=mission.content;
  $('testError').textContent=(!mission.title||!mission.content)?'此密令尚未填寫完整。':'';
  $('testResult').hidden=false;
}
function startTestDraw(){
  const missions=testNumbers.map(number=>({...readTestMission(number),stars:previewStars(number)}));
  const reserved=state.admin.members.filter(member=>member.reserved&&member.giftId);
  const complete=missions.every(mission=>mission.title&&mission.content);
  const reservedByOwner=new Map(reserved.map(member=>[member.id,member.reserved]));
  simulation={missions,reserved,reservedByOwner,occupied:new Set(),number:null,confirmed:false,confirmedStars:null};
  const options=state.admin.members.map(member=>{
    const name=member.label||member.id;
    return new Option(member.reserved?`${name} · 指定首抽 ${formatDraw(member.reserved)}`:name,member.id);
  });
  $('testRole').replaceChildren(new Option('一般特務',''),...options);
  $('testDrawControls').hidden=!complete;
  $('testSelectLabel').hidden=true;
  $('testAgain').hidden=false;
  $('testSealed').hidden=true;
  $('testResult').hidden=true;
  $('testError').textContent=complete?'':'請先填完 12 道密令的標題與內容，再開始模擬。無須儲存。';
  renderTestDraw();
}
function testAvailable(){
  const reserved=new Set(simulation.reserved.map(member=>member.reserved));
  return testNumbers.filter(number=>number!==simulation.number&&!reserved.has(number)&&!simulation.occupied.has(number));
}
function simulatedDrawStars(number){
  return selectedTestReservation()?numberStars(number):simulation.missions[number-1].stars;
}
function renderTestDraw(){
  const {number,confirmed}=simulation;
  const available=testAvailable();
  const stars=number?(simulation.confirmedStars??simulatedDrawStars(number)):null;
  $('testRole').disabled=!!number;
  $('testDraw').hidden=!!number;
  $('testPool').textContent=confirmed?'':`可重抽空號：${available.length}`;
  $('testFill').hidden=!number||confirmed||!available.length;
  $('testSealed').hidden=!number;
  $('testReroll').hidden=confirmed;
  $('testReroll').disabled=!available.length;
  $('testConfirm').hidden=confirmed;
  $('testReveal').hidden=!confirmed;
  $('testSeal').textContent=number?`密令 ${formatDraw(number)}${formatStars(stars)}`:'';
  $('testDrawNote').textContent=confirmed?'已確認編號。接下來可模擬選中這份禮物並解封。':
    available.length?'任務內容保持封存，確認編號後再貼到禮物上。':'這是最後一個號碼，請確認你的密令編號。';
}
function drawTestNumber(){
  if(!simulation||simulation.confirmed)return;
  const previous=simulation.number;
  const assigned=selectedTestReservation();
  const available=!previous&&assigned?[assigned]:testAvailable();
  if(!available.length)return;
  const number=available[Math.floor(Math.random()*available.length)];
  if(previous&&assigned){
    const missions=simulation.missions;
    [missions[previous-1],missions[number-1]]=[missions[number-1],missions[previous-1]];
    const reservation=simulation.reserved.find(member=>member.reserved===assigned);
    simulation.reserved=simulation.reserved.filter(member=>member!==reservation);
  }
  simulation.number=number;
  renderTestDraw();
}
function openMissionTest(random){
  if(!state?.isAdmin||$('adminView').hidden)return;
  $('testDrawControls').hidden=true;
  $('testAgain').hidden=true;
  if(random)startTestDraw();
  else{
    $('testSelect').replaceChildren(...testNumbers.map(number=>new Option(`密令 ${formatDraw(number)}`,number)));
    $('testSelectLabel').hidden=false;
    showTestMission(1);
  }
  $('missionTest').showModal();
}
$('previewMission').addEventListener('click',()=>openMissionTest(false));
$('randomMission').addEventListener('click',()=>openMissionTest(true));
$('testSelect').addEventListener('change',()=>showTestMission(Number($('testSelect').value)));
$('testDraw').addEventListener('click',drawTestNumber);
$('testReroll').addEventListener('click',drawTestNumber);
$('testRole').addEventListener('change',renderTestDraw);
$('testFill').addEventListener('click',()=>{
  for(const number of testAvailable())simulation.occupied.add(number);
  renderTestDraw();
});
$('testConfirm').addEventListener('click',()=>{
  if(!simulation?.number||simulation.confirmed)return;
  simulation.confirmedStars=simulatedDrawStars(simulation.number);
  simulation.confirmed=true;
  renderTestDraw();
});
$('testReveal').addEventListener('click',()=>{
  if(!simulation?.confirmed)return;
  $('testDrawControls').hidden=true;
  const {number,missions}=simulation;
  showTestMission(number,missions[number-1],simulation.confirmedStars);
});
$('testAgain').addEventListener('click',startTestDraw);
$('testClose').addEventListener('click',()=>$('missionTest').close());
$('missionTest').addEventListener('close',()=>{
  simulation=null;
  for(const id of ['testTitle','testContent','testNumber','testSeal','testError'])$(id).textContent='';
});
