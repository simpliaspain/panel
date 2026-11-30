const nodo = () => ({ innerHTML:'', textContent:'', value:'', dataset:{}, style:{},
  classList:{add(){},remove(){},toggle:()=>false,contains:()=>false},
  querySelector:()=>nodo(), querySelectorAll:()=>[], addEventListener(){},
  getBoundingClientRect:()=>({height:0,top:0,width:0}), closest:()=>nodo(),
  appendChild(){}, remove(){}, focus(){}, click(){}, scrollTo(){}, insertBefore(){},
  setAttribute(){}, getAttribute:()=>null, firstChild:null, children:[] });
globalThis.location = { hostname:'x', pathname:'/', search:'' };
globalThis.document = Object.assign(nodo(), {
  getElementById:()=>null, createElement:()=>nodo(), body:nodo(), head:nodo(), hidden:false });
globalThis.window = { addEventListener(){}, scrollTo(){}, scrollY:0, innerWidth:1400,
  matchMedia:()=>({matches:false,addEventListener(){}}), IntersectionObserver:class{observe(){}disconnect(){}} };
globalThis.IntersectionObserver = window.IntersectionObserver;
Object.defineProperty(globalThis,"navigator",{value:{clipboard:{writeText:async()=>{}}},configurable:true});
globalThis.localStorage = { getItem:()=>null, setItem(){}, removeItem(){} };
globalThis.supabase = { rpc: async()=>({data:[],error:null}),
  auth:{ getSession:async()=>({data:{session:null}}), onAuthStateChange(){},
         signInWithPassword:async()=>({error:null}), signOut:async()=>({}) } };
globalThis.createClient = () => globalThis.supabase;
// El panel lee la librería de window.supabase («const { createClient } =
// window.supabase») y usa sin «window.» cosas del navegador que Node no
// tiene. Lo justo para que el script cargue.
globalThis.window.supabase = globalThis.supabase;
globalThis.sessionStorage = globalThis.localStorage;
globalThis.history = { pushState(){}, replaceState(){}, back(){}, state:null };
globalThis.addEventListener = () => {};
globalThis.removeEventListener = () => {};
globalThis.MutationObserver = class { observe(){} disconnect(){} };
globalThis.ResizeObserver = class { observe(){} disconnect(){} };
globalThis.matchMedia = globalThis.window.matchMedia;
globalThis.requestAnimationFrame = f => setTimeout(f, 0);
globalThis.innerWidth = 1400; globalThis.innerHeight = 900;
globalThis.CSS = { escape: s => String(s) };
