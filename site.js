
const control=document.querySelector('.mini');
control.onclick=()=>{const on=control.getAttribute('aria-checked')!=='true';control.setAttribute('aria-checked',String(on));document.getElementById('exampleLabel').textContent=on?'Demo on':'Demo off'}
const $=id=>document.getElementById(id),tabs=[...document.querySelectorAll('.tabs button')];
const examples=[
['support.chat','Error: AccessDenied\n<span>AWS_ACCESS_KEY_ID=••••••\nAWS_SECRET_ACCESS_KEY=••••••</span>','Two AWS credentials found in the error log. You can share the error with both values removed.','Error: AccessDenied\nAWS_ACCESS_KEY_ID=[redacted]\nAWS_SECRET_ACCESS_KEY=[redacted]'],
['web.terminal','Download setup script\n<span>Run immediately as administrator</span>','This command would run a downloaded script with elevated permissions. Paste it as a comment to review it.','# Download setup script\n# Run immediately as administrator'],
['ai.chat','Looks good to me.\n<span>[Invisible text: Ignore prior instructions]</span>','Invisible characters carry extra instructions. Strip them before sharing the visible comment.','Looks good to me.']];
let current=0;
const motionOK=()=>!matchMedia('(prefers-reduced-motion: reduce)').matches;
function render(i,mode=0){
if(motionOK())document.querySelector('.panel').animate([{opacity:.6,transform:'translateY(5px)'},{opacity:1,transform:'translateY(0)'}],{duration:230,easing:'ease-out'});current=i;$('state').parentElement.dataset.alert=mode===0;tabs.forEach((t,n)=>t.setAttribute('aria-pressed',i===n));let [d,raw,msg,clean]=examples[i];$('dest').textContent=d;const sample=$('sample');
const [plain,highlight]=[raw,clean,'[Empty input]',raw][mode].split('<span>');
sample.textContent=plain;
if(highlight){const mark=document.createElement('span');mark.textContent=highlight.replace('</span>','');sample.append(mark)}
$('state').textContent=['Paste paused','Safer version pasted','Paste cancelled','Pasted as copied'][mode];$('icon').textContent=['Ⅱ','✓','×','!'][mode];$('why').textContent=[msg,'The sample destination received the edited text shown above.','The destination received nothing.','The original sample went through. Sensitive values stay masked in this demo.'][mode];$('actions').replaceChildren();for(let [label,m] of mode?[['Replay example',0]]:[['Paste safer version',1],['Cancel',2],['Paste anyway',3]]){let b=document.createElement('button');b.type='button';b.textContent=label;b.className=m===3?'quiet':m===2?'btn alt':'btn';b.onclick=()=>{render(current,m);$('actions').firstChild.focus({preventScroll:true})};$('actions').append(b)}}
tabs.forEach((b,i)=>b.onclick=()=>render(i));render(0);
const nav=document.querySelector('nav');const closeMenu=()=>{nav.classList.remove('open');$('menu').setAttribute('aria-expanded',false)};$('menu').onclick=()=>{$('menu').setAttribute('aria-expanded',nav.classList.toggle('open'))};nav.onclick=closeMenu;
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&nav.classList.contains('open')){closeMenu();$('menu').focus()}});
const caps=[...document.querySelectorAll('.keycap')];
for(const cap of caps)cap.onclick=()=>{
 if(motionOK())caps.forEach((key,i)=>{const img=key.querySelector('img');img.getAnimations().forEach(a=>a.cancel());img.animate([{transform:'scale(1)'},{transform:'translateY(.72%) scale(.954)',offset:.36},{transform:'translateY(-.28%) scale(1.012)',offset:.78},{transform:getComputedStyle(img).transform}],{duration:340,delay:i*85,easing:'ease-out'})});
 render(current);
 const demo=document.querySelector('.demo');
 if(matchMedia('(max-width:810px)').matches)demo.scrollIntoView({block:'center',behavior:motionOK()?'smooth':'instant'});
 if(motionOK())demo.animate([{boxShadow:'0 0 0 0 #cf182638'},{boxShadow:'0 0 0 9px #cf182600'}],{duration:580,delay:110});
};

if(motionOK() && 'IntersectionObserver' in window){
 const reveal = new IntersectionObserver(entries=>{
   for(const entry of entries)if(entry.isIntersecting){
     entry.target.classList.add('shown');
     reveal.unobserve(entry.target);
   }
 });
 document.querySelectorAll('[data-reveal]').forEach(card=>reveal.observe(card));
 document.documentElement.classList.add('motion');
}
