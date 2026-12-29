// Step 1 of 2 for odds-model.json: bot games, with a snapshot of the whole table (features in odds.js) at random moments and who won in the end.
// Run in a temporary folder, several at once: for i in 1 2 3 4; do node --max-old-space-size=3500 /path/to/tools/fit-odds.js d$i 21000 $i & done; wait
// Then: python3 /path/to/tools/fit-odds.py 32,16 80
const fs=require('fs'),D='../',{Game}=require(D+'game'),{botMove,choosePay}=require(D+'bot'),{features}=require(D+'odds'),{expectedWins}=require(D+'luck');
const [,,out,N,seed]=process.argv,X=[],M=[];let id=+seed*1e6;for(let i=0;i<+N;i++){const n=[3,2,3,4,3,5][i%6],l=Array.from({length:n},()=>Math.random()<.5?'hard':'normal');const g=new Game(l.map((_,j)=>({id:'p'+j,name:'P'+j,bot:true})));const S=[];let steps=0;
while(g.phase!=='over'&&g.turnNo<60*n){const w=g.waiting()[0],pd=g.pendingFor(w);if(!g.pending&&g.phase==='play'&&Math.random()<(g.turnNo===1&&g.playsLeft===3?.6:.16))S.push([g.turnNo/n,features(g)]);if(g.act(w,botMove(g,w,l[+w.slice(1)])))g.act(w,pd?(pd.stage==='pay'?{type:'pay',cards:choosePay(g,g.P(w),pd.amount)}:{type:'respond'}):{type:'end'})}
if(!g.winner)continue;const y=+g.winner.slice(1),e=expectedWins(g);id++;for(const [r,f] of S){f.forEach((v,j)=>{X.push(...v);M.push(id,n,y===j?1:0,r,g.turnNo/n,e['p'+j])})}}
fs.writeFileSync(out+'.x',Buffer.from(Float32Array.from(X).buffer));fs.writeFileSync(out+'.m',Buffer.from(Float64Array.from(M).buffer));console.log(out,M.length/6,'rows',X.length/(M.length/6),'features')
