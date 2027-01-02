'use strict';
const { Plugin, Modal, Notice, Scope, TFile } = require('obsidian');

const LANG = 'sketchgraph';
const NS = 'http://www.w3.org/2000/svg';
const W = 720, H = 480, PAD = 48;
const COLORS = { ink: 'var(--text-normal)', blue: '#3b82f6', red: '#ef4444', green: '#22a06b', orange: '#f59e0b', purple: '#8b5cf6' };

const uid = () => Math.random().toString(36).slice(2, 9);

const DISTRIBUTIONS = {
  normal: ['Normal bell curve', 'Symmetric normal distribution'],
  skewLeft: ['Left-skewed curve', 'Longer left tail (negative skew)'],
  skewRight: ['Right-skewed curve', 'Longer right tail (positive skew)'],
  highKurtosis: ['High-kurtosis curve', 'Heavier tails than normal (Student’s t, 5 degrees of freedom)'],
  lowKurtosis: ['Low-kurtosis curve', 'Lighter tails than normal (bounded biweight distribution)'],
};
const isDistribution = (kind) => Object.hasOwn(DISTRIBUTIONS, kind);
const DISTRIBUTION_RANGE = 4;
const DISTRIBUTION_TOP = .8;
const normalPDF = (z) => Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI);

// Normal CDF approximation, with absolute error below 8e-8.
function normalCDF(z) {
  const v = Math.abs(z);
  const t = 1 / (1 + .2316419 * v);
  const tail = normalPDF(v) * t * (.319381530 + t * (-.356563782 + t *
    (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z < 0 ? tail : 1 - tail;
}

/* All five densities below have mean 0 and variance 1. */
function distributionDensity(kind, z) {
  if (kind === 'normal') return normalPDF(z);
  if (kind === 'highKurtosis') return 8 / (3 * Math.PI * Math.sqrt(3)) * (1 + z * z / 3) ** -3;
  if (kind === 'lowKurtosis') return 15 / (16 * Math.sqrt(7)) * Math.max(0, 1 - z * z / 7) ** 2;
  const alpha = kind === 'skewLeft' ? -5 : 5;
  const originalMean = (alpha / Math.hypot(1, alpha)) * Math.sqrt(2 / Math.PI);
  const originalSD = Math.sqrt(1 - originalMean * originalMean);
  const u = originalMean + originalSD * z;
  return 2 * originalSD * normalPDF(u) * normalCDF(alpha * u);
}

function distributionSamples(kind) {
  return Array.from({ length: 161 }, (_, i) => {
    const z = DISTRIBUTION_RANGE * (i / 80 - 1);
    return [z, distributionDensity(kind, z)];
  });
}

function distributionSpec(chart) {
  const number = (value) => {
    const text = String(value ?? '').trim();
    const n = Number(text);
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text) || !Number.isFinite(n)) {
      throw new Error('Enter a finite mean and standard deviation.');
    }
    return n;
  };
  const mean = number(chart.mean), spread = number(chart.spread);
  if (spread <= 0) throw new Error('Standard deviation must be greater than zero.');
  if (spread < 1e-12 || spread > 1e12 || Math.abs(mean) > 1e12 ||
      spread < Math.abs(mean) * Number.EPSILON * 256) {
    throw new Error('Choose a smaller mean or a usable standard deviation (1e-12 to 1e12).');
  }
  return { mean, spread };
}

function densityPath(samples, x, y) {
  return samples.map(([z, d], i) => (i ? 'L' : 'M') + x(z).toFixed(3) + ',' + y(d).toFixed(3)).join(' ');
}

const REGRESSION_TEMPLATES = {
  regPositive: 'Positive linear relationship',
  regNegative: 'Negative linear relationship',
  regNone: 'No linear relationship',
  regStrong: 'Strong fit (high R²)',
  regWeak: 'Weak fit (low R²)',
  regOLS: 'OLS fitted line and residuals',
  regHomoscedastic: 'Homoskedastic regression',
  regHeteroscedastic: 'Heteroskedastic regression',
  regResidualGood: 'Residual plot – constant variance',
  regResidualFan: 'Residual plot – fan shape',
  regResidualCurve: 'Residual plot – nonlinearity',
  regResidualSerial: 'Residuals over time – serial correlation',
  regResidualIndependent: 'Residuals over time – no visible pattern',
  regQQ: 'Normal Q–Q plot',
  regQQNonNormal: 'Q–Q plot – heavy-tailed residuals',
  regOutlier: 'Outlier / influential observation',
  regIntervals: 'Confidence and prediction intervals',
  regLogLinear: 'Log-linear (exponential)',
  regLinearLog: 'Linear-log (diminishing slope)',
  regLogLog: 'Log-log (power relationship)',
};
const isRegression = kind => Object.hasOwn(REGRESSION_TEMPLATES, kind);

function ordinaryLeastSquares(points) {
  const n = points.length, mx = points.reduce((a,p) => a+p[0],0)/n, my = points.reduce((a,p)=>a+p[1],0)/n;
  const sxx = points.reduce((a,p)=>a+(p[0]-mx)**2,0);
  const slope = points.reduce((a,p)=>a+(p[0]-mx)*(p[1]-my),0)/sxx;
  const intercept = my-slope*mx, predict = x=>intercept+slope*x;
  const residuals = points.map(([x,y])=>y-predict(x));
  const sse = residuals.reduce((a,e)=>a+e*e,0), sst=points.reduce((a,p)=>a+(p[1]-my)**2,0);
  return {n,mx,my,sxx,slope,intercept,predict,residuals,sse,r2:1-sse/sst,se:Math.sqrt(sse/(n-2))};
}

/* Native editable graph elements. Values are illustrative; the fitted line is
   computed from the exact plotted points. Changing a point does not refit. */
function regressionTemplate(kind, view, color) {
  if (!isRegression(kind)) return [];
  const x = t => view.xmin+(view.xmax-view.xmin)*t, y = t=>view.ymin+(view.ymax-view.ymin)*t;
  const p = (a,b)=>({x:x(a),y:y(b)});
  const items=[];
  const point=(a,b,paint=color)=>items.push({id:uid(),type:'point',...p(a,b),color:paint,label:''});
  const line=(a,b,c,d,paint=color,dashed=false)=>items.push({id:uid(),type:'line',a:p(a,b),b:p(c,d),color:paint,dashed,label:''});
  const label=(a,b,text,paint='ink',fontSize=13)=>items.push({id:uid(),type:'text',...p(a,b),color:paint,label:text,fontSize});
  const path=(pts,paint=color,dashed=false)=>items.push({id:uid(),type:'curve',pts:pts.map(([a,b])=>p(a,b)),color:paint,dashed,label:''});
  const xs=Array.from({length:11},(_,i)=>.14+.072*i);
  const errors=[-.8,.6,-.4,.95,-.6,.2,-.9,.7,-.2,.9,-.45];
  const title=REGRESSION_TEMPLATES[kind];
  label(.08,.95,title,'ink',15);
  if (kind.startsWith('regResidual')) {
    line(.10,.49,.90,.49,'ink',true);
    let err=errors;
    if(kind==='regResidualSerial')err=[-.8,-.68,-.44,.2,.55,.78,.8,.3,-.3,-.55,-.8];
    if(kind==='regResidualIndependent')err=[.4,-.9,.65,.2,-.6,.85,-.3,-.7,.5,-.4,.1];
    xs.forEach((a,i)=>{
      let b=.49+err[i]*.16;
      if(kind==='regResidualFan')b=.49+err[i]*(.035+i*.0175);
      if(kind==='regResidualCurve')b=.42+.23*((i-5)/5)**2+err[i]*.035;
      point(a,b);
    });
    label(.11,.53,'0','ink',11);
    label(.11,.10,kind.includes('Serial')||kind.includes('Independent')?'Time →':'Fitted values →','ink',12);
    label(.11,.84,'Residuals','ink',12);
    return items;
  }
  if(kind==='regQQ'||kind==='regQQNonNormal') {
    line(.14,.15,.86,.85,'ink',true);
    for(let i=0;i<11;i++){
      const t=i/10, z=t*2-1;
      const b=kind==='regQQ'?.15+.7*t+.018*errors[i]:.50+.14*z+.22*z**3;
      point(.14+.72*t,b);
    }
    label(.11,.09,'Theoretical normal quantiles →','ink',12);
    label(.11,.86,'Sample quantiles','ink',12);
    return items;
  }
  if(['regLogLinear','regLinearLog','regLogLog'].includes(kind)) {
    const formula=kind==='regLogLinear'?'ln Y = b₀ + b₁ X':kind==='regLinearLog'?'Y = b₀ + b₁ ln X':'ln Y = b₀ + b₁ ln X';
    const f=kind==='regLogLinear'?t=>Math.exp(1.7*t):kind==='regLinearLog'?t=>Math.log(1+7*t):t=>(1+3*t)**1.5;
    const lo=f(0), hi=f(1), raw=Array.from({length:25},(_,i)=>[.14+.72*i/24,.16+.62*(f(i/24)-lo)/(hi-lo)]);
    path(raw,color);
    raw.filter((_,i)=>i%4===0).forEach(([a,b],i)=>point(a,b+.025*errors[i]));
    label(.13,.08,formula,'ink',13);label(.13,.86,'Original X,Y scale (illustrative)','ink',12);
    return items;
  }
  let pts=xs.map((a,i)=>[a,.25+.55*(a-.14)/.72+errors[i]*.075]);
  if(kind==='regNegative')pts=xs.map((a,i)=>[a,.76-.53*(a-.14)/.72+errors[i]*.065]);
  if(kind==='regNone')pts=xs.map((a,i)=>[a,.50+[.23,-.23,.07,-.17,.18,-.03,-.18,.15,-.08,.23,-.17][i]]);
  if(kind==='regStrong')pts=xs.map((a,i)=>[a,.25+.53*(a-.14)/.72+errors[i]*.025]);
  if(kind==='regWeak')pts=xs.map((a,i)=>[a,.42+.15*(a-.14)/.72+errors[i]*.24]);
  if(kind==='regHomoscedastic')pts=xs.map((a,i)=>[a,.26+.50*(a-.14)/.72+errors[i]*.095]);
  if(kind==='regHeteroscedastic')pts=xs.map((a,i)=>[a,.27+.42*(a-.14)/.72+errors[i]*(.025+.018*i)]);
  if(kind==='regOutlier')pts=[...pts.slice(0,10),[.89,.20]];
  if(kind==='regIntervals')pts=xs.map((a,i)=>[a,.35+.31*(a-.14)/.72+errors[i]*.052]);
  const fit=ordinaryLeastSquares(pts), left=.12, right=.88;
  if(kind==='regIntervals'){
    // n=11, 9 residual degrees of freedom: two-sided 95% t critical ≈2.262.
    const sample=Array.from({length:19},(_,i)=>left+(right-left)*i/18);
    const bound=(a,pred,sign)=>fit.predict(a)+sign*2.262*fit.se*Math.sqrt((pred?1:0)+1/fit.n+(a-fit.mx)**2/fit.sxx);
    for(const [pred,paint] of [[true,'purple'],[false,'green']]){
      const upper=sample.map(a=>[a,bound(a,pred,1)]),lower=sample.map(a=>[a,bound(a,pred,-1)]);
      items.push({id:uid(),type:'fill',pts:[...upper,...lower.slice().reverse()].map(([a,b])=>p(a,b)),color:paint,label:''});
      path(upper,paint,true);path(lower,paint,true);
    }
    label(.12,.11,'95% mean CI (green) • prediction (purple)','ink',11);
  }
  line(left,fit.predict(left),right,fit.predict(right),'red');
  pts.forEach(([a,b],i)=>{
    if(kind==='regOLS')line(a,b,a,fit.predict(a),'green',true);
    point(a,b,kind==='regOutlier'&&i===pts.length-1?'orange':color);
  });
  if(kind==='regOLS')label(.10,.10,'Vertical gaps = residuals (Y − Ŷ)','ink',12);
  else if(kind==='regOutlier')label(.10,.09,'Orange: influential observation','ink',12);
  else if(kind!=='regIntervals')label(.10,.10,'R² = '+fit.r2.toFixed(2)+'  •  illustrative OLS','ink',12);
  return items;
}

// Illustrative, formula-driven derivatives diagrams; all primitives remain editable.
// Source concepts: CFA 2027 Level I Derivatives LM2, LM4–10 (see docs).
const DERIVATIVE_GROUPS = {
  'Options': {
    dCallLong:'Call buyer (long call)', dCallShort:'Call seller (short call)',
    dPutLong:'Put buyer (long put)', dPutShort:'Put seller (short put)',
    dCallCompare:'Call buyer vs seller', dPutCompare:'Put buyer vs seller',
    dMoneynessCall:'Call moneyness at expiry', dMoneynessPut:'Put moneyness at expiry',
    dOptionVsForward:'Long call vs long forward', dShortPutVsForward:'Short put vs long forward',
  },
  'Forwards': {
    dForwardLong:'Forward buyer (long)', dForwardShort:'Forward seller (short)',
    dForwardCompare:'Long vs short forward', dForwardHedge:'Long asset + short forward hedge',
    dForwardSpot:'Spot vs forward price (cost of carry)', dForwardConvergence:'Forward price converges to spot',
    dForwardMTM:'Forward value at different spot prices', dCarryTenor:'Forward price by maturity (carry and income)', dFXForward:'FX forward vs spot (interest parity)',
    dFRALong:'FRA buyer (pay fixed)', dFRAShort:'FRA seller (receive fixed)', dFRATimeline:'FRA contract and settlement timeline',
  },
  'Futures': {
    dFutureLong:'Futures buyer (long)', dFutureShort:'Futures seller (short)',
    dFutureCompare:'Long vs short futures', dFutureConvergence:'Futures convergence and basis',
    dFutureMargin:'Daily settlement / margin balance', dFutureMarginCall:'Daily settlement and margin call', dConvexity:'Interest rate futures vs FRA convexity', dFutureRate:'Interest rate futures (price vs rate)',
  },
  'Swaps & credit': {
    dSwapPayFixed:'Interest rate swap — pay fixed', dSwapReceiveFixed:'Interest rate swap — receive fixed',
    dSwapCompare:'Fixed payer vs receiver', dSwapTimeline:'Swap cash-flow timeline',
    dSwapCurve:'Spot, forward and par swap curves', dSwapFRA:'Swap vs series of FRAs', dCDS:'Credit default swap cash flows',
  },
  'Option valuation': {
    dCallTime:'Call exercise value and time value', dPutTime:'Put exercise value and time value',
    dOptionUnderlying:'Call and put value vs spot', dOptionStrike:'Call and put value vs strike',
    dOptionVol:'Option value vs volatility', dOptionMaturity:'Option value vs time to maturity (r = 0)',
    dCallBounds:'European call value bounds', dPutBounds:'European put value bounds',
  },
  'Replication & parity': {
    dProtectivePut:'Protective put', dFiduciaryCall:'Fiduciary call',
    dParity:'Put–call parity portfolios', dSyntheticForward:'Synthetic long forward (call − put)',
    dSyntheticPut:'Synthetic put (call + bond − stock)', dSyntheticCall:'Synthetic call (put + stock − bond)',
    dSyntheticStock:'Synthetic stock (call − put + bond)', dSyntheticBond:'Synthetic bond (stock + put − call)',
    dForwardParity:'Put–call forward parity', dCreditExposure:'Option vs forward counterparty exposure',
    dEquityDebt:'Shareholder and debtholder payoffs',
  },
  'Binomial model': {
    dBinomialStock:'One-period underlying price tree', dBinomialCall:'One-period call valuation tree',
    dBinomialPut:'One-period put valuation tree', dBinomialHedge:'Riskless hedged portfolio',
  },
  'Option strategies (beyond Level I)': {
    dCoveredCall:'Covered call', dBullCall:'Bull call spread', dBearPut:'Bear put spread',
    dLongStraddle:'Long straddle', dShortStraddle:'Short straddle', dLongStrangle:'Long strangle',
    dShortStrangle:'Short strangle', dButterfly:'Long call butterfly', dIronCondor:'Iron condor',
    dCollar:'Protective collar',
  },
};
const DERIVATIVE_TEMPLATES = Object.assign({}, ...Object.values(DERIVATIVE_GROUPS));
const isDerivative = kind => Object.hasOwn(DERIVATIVE_TEMPLATES,kind);
const callPayoff=(s,k=100)=>Math.max(s-k,0);
const putPayoff=(s,k=100)=>Math.max(k-s,0);
function derivativeOption(s,k=100,t=1,vol=.25,r=.04) {
  if(t<=0) return {c:callPayoff(s,k),p:putPayoff(s,k)};
  const pv=k*Math.exp(-r*t);
  if(s<=0)return {c:0,p:pv};
  if(vol<=0)return {c:Math.max(s-pv,0),p:Math.max(pv-s,0)};
  const d1=(Math.log(s/k)+(r+vol*vol/2)*t)/(vol*Math.sqrt(t)),d2=d1-vol*Math.sqrt(t);
  return {c:s*normalCDF(d1)-pv*normalCDF(d2),p:pv*normalCDF(-d2)-s*normalCDF(-d1)};
}
function derivativeTemplate(kind,view,color='blue') {
  if(!isDerivative(kind))return [];
  const p=(a,b)=>({x:view.xmin+(view.xmax-view.xmin)*a,y:view.ymin+(view.ymax-view.ymin)*b});
  const items=[], add=(obj)=>items.push({id:uid(),...obj});
  const label=(a,b,text,paint='ink',fontSize=13)=>add({type:'text',...p(a,b),color:paint,label:text,fontSize});
  const line=(a,b,c,d,paint='ink',dashed=false)=>add({type:'line',a:p(a,b),b:p(c,d),color:paint,dashed,label:''});
  const dot=(a,b,paint=color)=>add({type:'point',...p(a,b),color:paint,label:''});
  const arrow=(a,b,c,d,paint='ink')=>add({type:'arrow',a:p(a,b),b:p(c,d),color:paint,label:''});
  const title=DERIVATIVE_TEMPLATES[kind];
  label(.04,.96,title,'ink',17);
  // Standalone plotted axes and unit labels: do not reinterpret the host graph's axes.
  // Exact piecewise-linear segments at every strike; smooth series sampled into a single pen path.
  const sample=(lo,hi,n=48)=>Array.from({length:n+1},(_,i)=>lo+(hi-lo)*i/n);
  function plot({xs,series,xticks,yticks,xname='Underlying price at expiry',yname='Amount per unit',note='',legend=true, markers=[]}) {
    const xmin=xs[0],xmax=xs.at(-1),values=series.flatMap(z=>xs.map(z.f));
    let ymin=yticks?Math.min(...yticks,...values):Math.min(0,...values),ymax=yticks?Math.max(...yticks,...values):Math.max(0,...values);
    if(ymin===ymax){ymin-=1;ymax+=1;}
    const nice=(n)=>{const m=10**Math.floor(Math.log10(Math.abs(n)||1));return Math.ceil(n/m)*m;};
    if(!yticks){const mag=nice(Math.max(Math.abs(ymin),Math.abs(ymax)));ymin=ymin<0?-mag:0;ymax=ymax>0?mag:0;yticks=sample(ymin,ymax,ymin<0&&ymax>0?4:2);}
    const x=v=>.16+.77*(v-xmin)/(xmax-xmin),y=v=>.23+.54*(v-ymin)/(ymax-ymin);
    const fmt=n=>Number(n.toFixed(2)).toString();
    line(.16,.23,.16,.79);line(.16,.23,.94,.23);
    label(.035,.815,yname,'ink',12);label(.50,.09,xname,'ink',12);
    for(const v of xticks||sample(xmin,xmax,4)){const a=x(v);line(a,.23,a,.221);label(a-.019,.18,fmt(v),'ink',11);}
    for(const v of yticks){const b=y(v);line(.15,b,.16,b);label(.055,b-.008,fmt(v),'ink',11);}
    if(ymin<=0 && ymax>=0 && ymin!==0)line(.16,y(0),.93,y(0),'ink',true);
    if(legend)series.forEach((z,i)=>{const a=.04+(i%2)*.47,b=.89-Math.floor(i/2)*.04;line(a,b,a+.05,b,z.paint||color,!!z.dashed);label(a+.06,b-.007,z.name,z.paint||color,11);});
    for(const z of series){
      const pts=xs.map(v=>[x(v),y(z.f(v))]);
      if(z.smooth){add({type:'pen',pts:pts.map(([a,b])=>{const q=p(a,b);return [q.x,q.y]}),color:z.paint||color,dashed:!!z.dashed,label:''});}
      else for(let i=0;i<pts.length-1;i++)line(...pts[i],...pts[i+1],z.paint||color,!!z.dashed);
      if(z.dot)pts.forEach(([a,b])=>dot(a,b,z.paint||color));
    }
    for(const m of markers){const a=x(m.x),b=y(m.y);line(a,.23,a,.77,'ink',true);dot(a,b,'green');label(a+.018,b+.025,m.label,'green',11);}
    if(note)label(.04,.025,note,'ink',11);
  }
  const price=[0,100,200], ticks=[0,50,100,150,200];
  const c=s=>callPayoff(s),put=s=>putPayoff(s),fwd=s=>s-100;
  const opt={
    dCallLong:[c,10,'Buyer: max(S − K, 0) − premium','B/E 110; max loss 10'],
    dCallShort:[s=>-c(s),-10,'Seller: premium − max(S − K, 0)','B/E 110; max gain 10'],
    dPutLong:[put,10,'Buyer: max(K − S, 0) − premium','B/E 90; max loss 10'],
    dPutShort:[s=>-put(s),-10,'Seller: premium − max(K − S, 0)','B/E 90; max gain 10']
  };
  if(opt[kind]){
    const [f,premium,formula,be]=opt[kind];
    plot({xs:price,xticks:ticks,series:[{f:s=>f(s)-premium,name:'Profit (premium included)',paint:color},{f,name:'Payoff (before premium)',paint:'orange',dashed:true}],note:'K = 100 • premium = 10 • '+be+'. '+formula,yname:'Payoff / profit',markers:[{x:kind.startsWith('dCall')?110:90,y:0,label:'B/E'}]});
    return items;
  }
  const cmp=(xs,series,note,xname,yname,xticks,yticks)=>plot({xs,series,note,xname,yname,xticks,yticks});
  const pair=(a,b,note,xs=price,xname='Underlying price at expiry',yname='Profit / payoff',xticks=ticks)=>cmp(xs,[{f:a,name:'Buyer / long',paint:color},{f:b,name:'Seller / short',paint:'red'}],note,xname,yname,xticks);
  if(kind==='dCallCompare'||kind==='dPutCompare'){const f=kind==='dCallCompare'?c:put;pair(s=>f(s)-10,s=>10-f(s),'K = 100, premium = 10; buyer and seller profits sum to zero.');return items;}
  if(kind==='dMoneynessCall'||kind==='dMoneynessPut'){
    const isCall=kind==='dMoneynessCall';
    cmp(price,[{f:isCall?c:put,name:'Intrinsic payoff at expiry',paint:color}],isCall?'S < K: OTM • S = K: ATM • S > K: ITM':'S < K: ITM • S = K: ATM • S > K: OTM','Underlying price at expiry','Exercise value',ticks);return items;
  }
  if(['dForwardLong','dForwardShort','dFutureLong','dFutureShort','dForwardCompare','dFutureCompare'].includes(kind)){
    const both=kind.endsWith('Compare'),short=kind.endsWith('Short'),fut=kind.startsWith('dFuture');
    const note=fut?'Initial futures price = 100; cumulative daily settlement, ignoring interest.':'Delivery price = 100; payoff at maturity (zero initial contract value).';
    if(both)pair(fwd,s=>-fwd(s),note);
    else cmp(price,[{f:short?s=>-fwd(s):fwd,name:short?'Short payoff':'Long payoff',paint:color}],note,'Underlying price at expiry','Payoff',ticks);
    return items;
  }
  if(kind==='dOptionVsForward'||kind==='dShortPutVsForward'){
    cmp(price,[{f:fwd,name:'Long forward payoff',paint:color},{f:kind==='dOptionVsForward'?c:s=>-put(s),name:kind==='dOptionVsForward'?'Long call payoff':'Short put payoff',paint:'orange'}],'Same strike/delivery price = 100; option premium excluded.','Underlying price at expiry','Payoff',ticks);return items;
  }
  if(kind==='dForwardHedge'){
    cmp(price,[{f:s=>s-100,name:'Long asset profit',paint:color},{f:s=>100-s,name:'Short forward payoff',paint:'red'},{f:()=>0,name:'Combined profit',paint:'green'}],'Asset bought at 100 and forward delivery price 100; zero carry assumed.','Underlying price at expiry','Profit',ticks);return items;
  }
  if(kind==='dForwardSpot'||kind==='dFXForward'){
    const rate=kind==='dFXForward'?1.04/1.02:1.04;
    cmp([0,100,200],[{f:s=>s,name:'Spot price',paint:'orange',dashed:true},{f:s=>s*rate,name:'Forward price',paint:color}],kind==='dFXForward'?'Domestic rate 4%, foreign rate 2%, 1 year; F = S × 1.04 / 1.02.':'1 year, risk-free rate 4%, no income/storage; F = S × 1.04.','Spot price','Forward price',ticks);return items;
  }
  if(kind==='dCarryTenor'){
    const xs=sample(0,5,20);cmp(xs,[{f:t=>100*(1.04)**t,name:'No income: carry = 4%',paint:color,smooth:true},{f:t=>100*(1.04/1.06)**t,name:'Income yield 6% > carry',paint:'orange',smooth:true},{f:()=>100,name:'Spot today = 100',paint:'green',dashed:true,smooth:true}],'Illustration: F = S × [(1 + r)/(1 + income yield)]ᵀ; annual compounding.','Years to expiry','Forward price',[0,1,2,3,4,5],[80,90,100,110,120,130]);return items;
  }
  if(kind==='dForwardConvergence'||kind==='dFutureConvergence'){
    const fut=kind==='dFutureConvergence', spots=[100,106,103,110,108],fw=spots.map((s,i)=>s*(1+.04*(1-i/4)));
    cmp([0,1,2,3,4],[{f:i=>spots[i],name:'Spot (illustrative)',paint:'orange'},{f:i=>fw[i],name:fut?'Futures':'New forward price',paint:color}], 'Positive carry shrinks as maturity approaches; basis = spot − futures/forward.','Time elapsed → maturity','Price',[0,1,2,3,4],[95,100,105,110,115]);return items;
  }
  if(kind==='dForwardMTM'){
    cmp(price,[{f:s=>s-100/1.04,name:'Long contract MTM',paint:color},{f:s=>100/1.04-s,name:'Short contract MTM',paint:'red'}],'One year remains; delivery price 100, r = 4%; V = S − PV(K).','Current spot price','Contract value',ticks);return items;
  }
  if(['dFRALong','dFRAShort','dSwapPayFixed','dSwapReceiveFixed','dSwapCompare'].includes(kind)){
    const fra=kind.startsWith('dFRA'),short=kind.endsWith('Short')||kind.endsWith('ReceiveFixed');
    const pay=r=>fra?(r-5)*.5/(1+r/100*.5):(r-5)*.5;
    const receive=r=>-pay(r),xs=fra?sample(0,10,20):[0,5,10];
    const note=fra?'Notional 100, fixed 5%, 6 months; settlement discounted at observed rate.':'Notional 100, fixed 5%, 6-month period; net cash flow at payment date.';
    cmp(xs,kind==='dSwapCompare'?[{f:pay,name:'Pay fixed',paint:color},{f:receive,name:'Receive fixed',paint:'red'}]:[{f:short?receive:pay,name:short?'Receive fixed, pay floating':'Pay fixed, receive floating',paint:color,smooth:fra}],note,'Observed floating rate (%)','Net cash flow',[0,2.5,5,7.5,10]);return items;
  }
  if(kind==='dFRATimeline'){
    line(.10,.52,.90,.52);for(const [x,t] of [[.1,'Trade date'],[.45,'FRA settlement'],[.9,'Loan maturity']]){dot(x,.52,'ink');label(x-.08,.43,t,'ink',13);}
    arrow(.10,.68,.45,.68,'blue');label(.11,.73,'3-month forward start','blue',13);
    arrow(.45,.30,.90,.30,'orange');label(.48,.24,'6-month interest period','orange',13);
    label(.07,.84,'Today: agree fixed rate. At 3 months: observe rate, settle PV.','ink',13);
    label(.07,.09,'Underlying loan period ends at 9 months; no principal exchanged.','ink',12);return items;
  }
  if(kind==='dFutureMargin'||kind==='dFutureMarginCall'){
    const mc=kind==='dFutureMarginCall',bal=mc?[20,17,13,20,18,22]:[20,24,21,16,23,26];
    cmp([0,1,2,3,4,5],[{f:i=>bal[i],name:'Margin balance',paint:color,dot:true},{f:()=>15,name:'Maintenance margin',paint:'red',dashed:true},{f:()=>20,name:'Initial margin',paint:'orange',dashed:true}],(mc?'Day 2 balance 13 < maintenance 15; top up 7 to initial 20 before day 3.':'Long one unit, initial margin 20; daily P/L = price change; no margin call here.'),'Trading day','Margin balance',[0,1,2,3,4,5],[10,15,20,25,30]);return items;
  }
  if(kind==='dConvexity'){
    const xs=sample(0,10,30),f=r=>(r-5)*.5, g=r=>f(r)/(1+r/100*.5);
    cmp(xs,[{f,name:'Linear futures-equivalent payoff',paint:color,smooth:true},{f:g,name:'FRA: discounted settlement',paint:'red',smooth:true}],'Same notional 100, fixed rate 5%, half-year; compare timing, not actual quotes.','Floating rate (%)','Settlement amount',[0,2.5,5,7.5,10]);return items;
  }
  if(kind==='dFutureRate'){
    cmp([0,5,10],[{f:r=>100-r,name:'Futures quote = 100 − implied rate',paint:color}],'A rate rise means a fall in the quoted short-term rate futures price.','Implied annual rate (%)','Futures quote',[0,2.5,5,7.5,10],[90,92.5,95,97.5,100]);return items;
  }
  if(kind==='dSwapTimeline'||kind==='dCDS'){
    const cds=kind==='dCDS';
    label(.08,.84,cds?'Protection buyer':'Fixed-rate payer','ink',14);label(.68,.84,cds?'Protection seller':'Floating-rate payer','ink',14);
    add({type:'rectangle',a:p(.06,.54),b:p(.26,.77),color:'blue',label:cds?'Buyer':'Party A'});
    add({type:'rectangle',a:p(.72,.54),b:p(.92,.77),color:'red',label:cds?'Seller':'Party B'});
    arrow(.27,.71,.71,.71,'blue');label(.34,.75,cds?'Periodic premium':'Fixed interest','blue');
    arrow(.71,.59,.27,.59,'red');label(.34,.54,cds?'Credit-event payment':'Floating interest','red');
    line(.10,.30,.90,.30);for(let i=0;i<5;i++){const x=.10+.20*i;dot(x,.30,'ink');label(x-.025,.24,'t'+i,'ink',11);}
    label(.08,.12,cds?'Premium payments stop after covered credit event or maturity.':'Net periodic interest exchange; notional normally not exchanged.','ink',12);
    return items;
  }
  if(kind==='dSwapFRA'){
    line(.10,.47,.90,.47);
    for(let i=0;i<5;i++){const x=.10+.20*i;dot(x,.47,'ink');label(x-.03,.41,'t'+i,'ink',12);}
    for(let i=0;i<4;i++){const x=.10+.20*i;arrow(x,.62,x+.18,.62,'blue');label(x+.025,.67,'FRA '+(i+1),'blue',12);}
    arrow(.10,.24,.90,.24,'green');label(.24,.18,'Swap: same fixed rate for every payment','green',13);
    label(.07,.84,'FRAs each have their own forward fixed rate; the swap rate is a par rate.','ink',12);
    return items;
  }
  if(kind==='dSwapCurve'){
    const rates=[.02,.03,.04,.05,.06],disc=rates.map((r,i)=>(1+r)**(-(i+1))),fw=rates.map((r,i)=>i?disc[i-1]/disc[i]-1:r),par=disc.map((d,i)=>(1-d)/disc.slice(0,i+1).reduce((a,b)=>a+b,0));
    cmp([1,2,3,4,5],[{f:i=>rates[i-1]*100,name:'Spot rate',paint:color},{f:i=>fw[i-1]*100,name:'One-year forward',paint:'orange'},{f:i=>par[i-1]*100,name:'Par swap rate',paint:'green'}],'Annual periods; forward and par rates calculated from spot discount factors.','Maturity (years)','Annual rate (%)',[1,2,3,4,5]);return items;
  }
  if(kind==='dCallTime'||kind==='dPutTime'||kind==='dCallBounds'||kind==='dPutBounds'){
    const call=kind.startsWith('dCall'),prop=call?'c':'p',pv=100*Math.exp(-.04),floor=s=>call?Math.max(s-pv,0):Math.max(pv-s,0),theo=s=>derivativeOption(s)[prop];
    const bounds=kind.endsWith('Bounds');
    cmp(sample(0,200),[{f:theo,name:'European option value',paint:color,smooth:true},{f:floor,name:bounds?'Lower bound':'Discounted exercise value',paint:'orange',smooth:true},...(bounds?[{f:call?s=>s:()=>pv,name:'Upper bound',paint:'green',smooth:true}]:[])],bounds?'No dividends, K = 100, r = 4%, T = 1y.':'Time value = option value less discounted exercise value; K = 100, T = 1y.','Current underlying price','Option value',ticks);return items;
  }
  if(['dOptionUnderlying','dOptionStrike','dOptionVol','dOptionMaturity'].includes(kind)){
    const config={dOptionUnderlying:[0,200,'Current underlying price',s=>derivativeOption(s)],dOptionStrike:[40,160,'Strike price',k=>derivativeOption(100,k)],dOptionVol:[0,60,'Volatility (%)',v=>derivativeOption(100,100,1,v/100)],dOptionMaturity:[0,3,'Time to maturity (years)',t=>derivativeOption(100,100,t,.25,0)]}[kind];
    const [lo,hi,xname,fn]=config;
    cmp(sample(lo,hi),[{f:v=>fn(v).c,name:'European call',paint:color,smooth:true},{f:v=>fn(v).p,name:'European put',paint:'red',smooth:true}],'Illustration: no dividends; other inputs held constant; '+(kind==='dOptionMaturity'?'r = 0.':'r = 4%.'),xname,'Option value',sample(lo,hi,4));return items;
  }
  const parity={
    dProtectivePut:[s=>s+put(s),'Stock + put',s=>s,'Stock alone','K = 100; terminal payoff, before purchase cost.'],
    dFiduciaryCall:[s=>100+c(s),'Bond + call',()=>100,'Bond alone','Bond pays 100 at expiry; terminal payoff, before cost.'],
    dParity:[s=>s+put(s),'Stock + put',s=>100+c(s),'Bond + call (same payoff)','Both portfolios have identical terminal values; S + P = C + PV(K).'],
    dSyntheticForward:[s=>c(s)-put(s),'Long call − long put',fwd,'Long forward (same payoff)','K = 100; ignore inception premiums for terminal payoff.'],
    dSyntheticPut:[s=>c(s)+100-s,'Call + bond − stock',put,'Long put (same payoff)','Bond pays K at expiry; terminal payoffs coincide.'],
    dSyntheticCall:[s=>put(s)+s-100,'Put + stock − bond',c,'Long call (same payoff)','Bond repayment K at expiry; terminal payoffs coincide.'],
    dSyntheticStock:[s=>c(s)-put(s)+100,'Call − put + bond',s=>s,'Long stock (same payoff)','Bond pays K at expiry; terminal payoffs coincide.'],
    dSyntheticBond:[s=>s+put(s)-c(s),'Stock + put − call',()=>100,'Bond (same payoff)','Bond pays K at expiry; terminal payoffs coincide.'],
    dForwardParity:[s=>c(s)-put(s),'Call − put',s=>s-100,'Forward payoff (same)','K = 100; C − P = PV(F₀ − K) under put–call forward parity.'],
    dEquityDebt:[s=>Math.max(s-100,0),'Equity payoff',s=>Math.min(s,100),'Debt payoff','Firm asset value S, promised debt 100, limited liability.']
  };
  if(kind==='dCreditExposure'){
    cmp(price,[{f:c,name:'Call buyer / long forward exposure',paint:color},{f:put,name:'Short forward exposure',paint:'red'}],'At maturity option seller has no positive exposure; either forward side may be owed.','Underlying price at expiry','Positive exposure',ticks);return items;
  }
  if(parity[kind]){
    const [a,an,b,bn,note]=parity[kind];
    cmp(price,[{f:a,name:an,paint:color},{f:b,name:bn,paint:'orange',dashed:true}],note,kind==='dEquityDebt'?'Firm asset value at expiry':'Underlying price at expiry','Terminal payoff',ticks);return items;
  }
  if(kind.startsWith('dBinomial')){
    const S=100,U=120,D=80,K=100,R=1.04,q=(R*S-D)/(U-D),isPut=kind==='dBinomialPut',isStock=kind==='dBinomialStock',hedge=kind==='dBinomialHedge';
    const fu=isPut?putPayoff(U,K):callPayoff(U,K),fd=isPut?putPayoff(D,K):callPayoff(D,K),v=(q*fu+(1-q)*fd)/R,delta=(fu-fd)/(U-D);
    const val=isStock?'S₀ = 100':hedge?'Δ = '+delta.toFixed(2)+' shares; short 1 call':(isPut?'P₀ = ':'C₀ = ')+v.toFixed(2);
    const up=isStock?'Sᵤ = 120':hedge?'ΔSᵤ − Cᵤ = '+(delta*U-fu).toFixed(2):'Payoff = '+fu;
    const down=isStock?'Sᵈ = 80':hedge?'ΔSᵈ − Cᵈ = '+(delta*D-fd).toFixed(2):'Payoff = '+fd;
    dot(.18,.50,color);dot(.72,.74,'green');dot(.72,.26,'red');
    arrow(.20,.51,.69,.73,'green');arrow(.20,.49,.69,.27,'red');
    label(.06,.56,val,'ink',14);label(.65,.80,up,'green',14);label(.65,.19,down,'red',14);
    label(.33,.65,'q = '+q.toFixed(2),'green',12);label(.33,.33,'1 − q = '+(1-q).toFixed(2),'red',12);
    label(.06,.09,hedge?'Same payoff in both states; discount riskless cash flow at 4%.':'One period, strike 100; risk-neutral q = (1.04 − 0.8) / (1.2 − 0.8).','ink',12);
    label(.08,.87,'Today (t = 0)                    Expiry (t = 1)','ink',12);return items;
  }
  const strat={
    dCoveredCall:[s=>s-100-c(s)+10,'Long stock + short call',[100]],
    dBullCall:[s=>callPayoff(s,90)-callPayoff(s,110)-8,'Long 90 call / short 110 call, debit 8',[90,110]],
    dBearPut:[s=>putPayoff(s,110)-putPayoff(s,90)-8,'Long 110 put / short 90 put, debit 8',[90,110]],
    dLongStraddle:[s=>c(s)+put(s)-20,'Buy call and put K = 100, debit 20',[100]],
    dShortStraddle:[s=>20-c(s)-put(s),'Sell call and put K = 100, credit 20',[100]],
    dLongStrangle:[s=>callPayoff(s,110)+putPayoff(s,90)-10,'Long 110 call + long 90 put, debit 10',[90,110]],
    dShortStrangle:[s=>10-callPayoff(s,110)-putPayoff(s,90),'Short 110 call + short 90 put, credit 10',[90,110]],
    dButterfly:[s=>callPayoff(s,80)-2*c(s)+callPayoff(s,120)-6,'Calls: +80, −2 × 100, +120; debit 6',[80,100,120]],
    dIronCondor:[s=>putPayoff(s,80)-putPayoff(s,90)-callPayoff(s,110)+callPayoff(s,120)+4,'Long 80P, short 90P/110C, long 120C; credit 4',[80,90,110,120]],
    dCollar:[s=>s-100+putPayoff(s,90)-callPayoff(s,110),'Long stock at 100, long 90P, short 110C; zero net premium',[90,110]]
  };
  if(strat[kind]){const [f,note,strikes]=strat[kind];cmp([0,...strikes,200],[{f,name:'Net profit at expiry',paint:color}],note,'Underlying price at expiry','Profit',ticks);return items;}
  return [];
}

const CHART_TEMPLATES = {
  bar: 'Vertical bars',
  horizontal: 'Horizontal bars',
  histogram: 'Histogram',
  ...Object.fromEntries(Object.entries(DISTRIBUTIONS).map(([kind, [name]]) => [kind, name])),
  ...REGRESSION_TEMPLATES,
  ...DERIVATIVE_TEMPLATES,
};

/* The bars are normal graph rectangles, not a chart that recalculates when edited. */
function chartTemplate(kind, view, color) {
  if (!Object.hasOwn(CHART_TEMPLATES, kind)) return [];
  if (isRegression(kind)) return regressionTemplate(kind, view, color);
  if (isDerivative(kind)) return derivativeTemplate(kind, view, color);
  const { xmin, xmax, ymin, ymax } = view;
  const x = (t) => xmin * (1 - t) + xmax * t;
  const y = (t) => ymin * (1 - t) + ymax * t;
  if (isDistribution(kind)) return [{
    type: 'distribution', preset: kind, id: uid(), color, label: '',
    a: { x: x(.1), y: y(.14) }, b: { x: x(.9), y: y(.9) },
  }];
  const baseline = (min, max) => min <= 0 && max > 0 && -min / (max - min) <= 0.25 ? 0 : min;
  const horizontal = kind === 'horizontal';
  const histogram = kind === 'histogram';
  const heights = histogram ? [0.24, 0.5, 0.8, 0.55, 0.29, 0.16] : [0.36, 0.66, 0.48, 0.82];
  const count = heights.length, step = 0.8 / count;
  const gap = histogram ? 0 : step * 0.19;
  return heights.map((height, i) => {
    const n = horizontal ? count - 1 - i : i;
    const start = 0.1 + n * step + gap, end = 0.1 + (n + 1) * step - gap;
    return { type: 'rectangle', id: uid(), color, filled: true, label: '',
      a: horizontal ? { x: baseline(xmin, xmax), y: y(start) } : { x: x(start), y: baseline(ymin, ymax) },
      b: horizontal ? { x: x(height), y: y(end) } : { x: x(end), y: y(height) } };
  });
}
const clone = (o) => JSON.parse(JSON.stringify(o));

function blank() {
  return { id: uid(), view: { xmin: 0, xmax: 10, ymin: 0, ymax: 10, step: 1, xlabel: 'x', ylabel: 'y', title: '', grid: true, numbers: true }, items: [] };
}

function parse(source) {
  if (!source.trim()) return blank();
  const d = JSON.parse(source);
  const b = blank();
  return { id: d.id || b.id, view: Object.assign(b.view, d.view), items: Array.isArray(d.items) ? d.items : [] };
}

function serialize(d) {
  const items = d.items.map((i) => JSON.stringify(i)).join(',\n');
  return `{"id":${JSON.stringify(d.id)},\n"view":${JSON.stringify(d.view)},\n"items":[\n${items}\n]}`.replace('[\n\n]', '[]');
}

const block = (d) => '```' + LANG + '\n' + serialize(d) + '\n```';

/* Find the sketchgraph block for this graph inside markdown text. Returns null if not found. */
function findBlock(text, data, lineHint) {
  const lines = text.split('\n');
  const found = [];
  for (let i = 0; i < lines.length; i++) {
    const open = lines[i].match(/^([\s>]*)(`{3,}|~{3,})\s*sketchgraph\s*$/);
    if (!open) continue;
    let j = i + 1;
    while (j < lines.length && !lines[j].slice(open[1].length).trim().startsWith(open[2])) j++;
    if (j >= lines.length) break;
    const body = lines.slice(i + 1, j).map((l) => l.slice(open[1].length)).join('\n');
    let id = null;
    try { id = JSON.parse(body).id || null; } catch (e) { /* empty or invalid block */ }
    found.push({ i, j, id, prefix: open[1], empty: !body.trim() });
    i = j;
  }
  const same = found.filter((f) => f.id === data.id);
  const pool = same.length ? same : found.filter((f) => f.empty);
  const hit = pool.find((f) => f.i === lineHint) || pool[0];
  return hit ? { lines, hit } : null;
}

function replaceBlock(text, data, lineHint) {
  const f = findBlock(text, data, lineHint);
  if (!f) return null;
  const { lines, hit } = f;
  const body = serialize(data).split('\n').map((l) => hit.prefix + l);
  lines.splice(hit.i + 1, hit.j - hit.i - 1, ...body);
  return lines.join('\n');
}

/* A copy gets its own id so that saving one graph never touches the other. */
const copyOf = (data) => Object.assign(clone(data), { id: uid() });

/* Remove the graph's block. Returns null if not found. */
function removeBlock(text, data, lineHint) {
  const f = findBlock(text, data, lineHint);
  if (!f) return null;
  const { lines, hit } = f;
  lines.splice(hit.i, hit.j - hit.i + 1);
  if (hit.i > 0 && lines[hit.i - 1] === '' && lines[hit.i] === '') lines.splice(hit.i, 1);
  return lines.join('\n');
}

/* Insert a copy of the graph right below the original. Returns null if not found. */
function duplicateBlock(text, data, lineHint) {
  const f = findBlock(text, data, lineHint);
  if (!f) return null;
  const { lines, hit } = f;
  const added = ['', ...block(copyOf(data)).split('\n')].map((l) => hit.prefix + l);
  lines.splice(hit.j + 1, 0, ...added);
  return lines.join('\n');
}

/* ---------- geometry ---------- */
function scales(v) {
  const sx = (W - 2 * PAD) / (v.xmax - v.xmin), sy = (H - 2 * PAD) / (v.ymax - v.ymin);
  return {
    X: (x) => PAD + (x - v.xmin) * sx,
    Y: (y) => H - PAD - (y - v.ymin) * sy,
    ix: (px) => v.xmin + (px - PAD) / sx,
    iy: (py) => v.ymin + (H - PAD - py) / sy,
  };
}

function resolve(data, p) {
  if (p.ref) {
    const t = data.items.find((i) => i.id === p.ref);
    if (t) return t;
  }
  return p;
}

const SHAPES = [
  ['circle', 'Circle', 'o'], ['square', 'Square', 'q'], ['rectangle', 'Rectangle', 'r'],
  ['ellipse', 'Ellipse', 'u'], ['triangle', 'Triangle', 'i'], ['diamond', 'Diamond', 'm'],
  ['venn2', 'Venn diagram (2 sets)', 'b'], ['venn3', 'Venn diagram (3 sets)', 'n'],
];
const isVenn = (it) => it?.type === 'venn2' || it?.type === 'venn3';

const CHARTS = {
  bar: ['Bar chart', 'Category, value (one pair per line)', 'A, 12\nB, 7\nC, 15\nD, -3', 'Category', 'Value'],
  horizontal: ['Horizontal bar', 'Category, value (one pair per line)', 'A, 12\nB, 7\nC, 15\nD, -3', 'Value', 'Category'],
  histogram: ['Histogram', 'Raw numbers separated by commas, spaces, or newlines', '2, 3, 3, 4, 5, 5, 5, 6, 7, 9, 10', 'Value', 'Frequency'],
  polygon: ['Frequency polygon', 'Raw numbers separated by commas, spaces, or newlines', '2, 3, 3, 4, 5, 5, 5, 6, 7, 9, 10', 'Bin midpoint', 'Frequency'],
  cumulative: ['Ogive (cumulative frequency)', 'Raw numbers separated by commas, spaces, or newlines', '2, 3, 3, 4, 5, 5, 5, 6, 7, 9, 10', 'Bin boundary', 'Cumulative count'],
  line: ['Line chart', 'X, Y (one numeric pair per line)', '1, 4\n2, 8\n3, 6\n4, 12\n5, 9', 'X', 'Y'],
  scatter: ['Scatter plot', 'X, Y (one numeric pair per line)', '1, 3\n2, 2\n3, 6\n4, 5\n5, 8', 'X', 'Y'],
  box: ['Box plot', 'Raw numbers separated by commas, spaces, or newlines', '2, 3, 3, 4, 5, 5, 6, 7, 9, 18', 'Value', ''],
  pie: ['Pie chart', 'Category, nonnegative value (one pair per line)', 'A, 30\nB, 50\nC, 20', '', ''],
  ...Object.fromEntries(Object.entries(DISTRIBUTIONS).map(([kind, [name, help]]) =>
    [kind, [name, help, '', 'Value', 'Probability density']])),
};
const isChart = (it) => it?.type === 'chart';
const grouped = (kind) => ['histogram', 'polygon', 'cumulative'].includes(kind);
const univariate = (kind) => grouped(kind) || kind === 'box';
const categorical = (kind) => ['bar', 'horizontal', 'pie'].includes(kind);
const statFormat = (v) => String(+Number(v).toPrecision(5));
const shorten = (s, n) => { const chars = Array.from(String(s)); return chars.length > n ? chars.slice(0, n - 1).join('') + '…' : chars.join(''); };
function statData(kind, raw, bins) {
  if (!Object.hasOwn(CHARTS, kind)) throw new Error('Choose a chart type.');
  const source = String(raw ?? '').trim();
  if (!source || source.length > 40000) throw new Error('Enter data (maximum 40,000 characters).');
  const number = (value) => {
    const text = value.trim(), n = Number(text);
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text) || !Number.isFinite(n) || Math.abs(n) > 1e100) throw new Error('Use finite numbers without currency signs, %, or thousands separators.');
    return n;
  };
  if (univariate(kind)) {
    const xs = source.split(/[\s,;]+/).map(number);
    if (xs.length > 2000) throw new Error('Enter up to 2,000 observations.');
    if (grouped(kind) && String(bins ?? '').trim() && (!/^\d+$/.test(String(bins).trim()) || +bins < 1 || +bins > 40)) throw new Error('Bins must be a whole number from 1 to 40, or blank for Auto.');
    return xs;
  }
  const lines = source.split(/\r?\n/).filter((x) => x.trim());
  const limit = kind === 'pie' ? 12 : categorical(kind) ? 50 : 500;
  if (lines.length > limit) throw new Error('Enter up to ' + limit + ' rows for this chart.');
  const pairs = lines.map((row, i) => {
    const sep = row.includes('\t') ? '\t' : ',';
    const last = row.lastIndexOf(sep);
    if (last < 0 || !row.slice(0, last).trim()) throw new Error('Row ' + (i + 1) + ' needs two entries.');
    const first = row.slice(0, last).trim();
    let second;
    try { second = number(row.slice(last + 1)); }
    catch { throw new Error('Row ' + (i + 1) + ': enter a numeric value without %, currency signs, or thousands separators.'); }
    return [categorical(kind) ? first : number(first), second];
  });
  if (kind === 'pie' && (pairs.some(([, n]) => n < 0) || !pairs.some(([, n]) => n > 0))) throw new Error('Pie values must be nonnegative, with at least one above zero.');
  if (kind === 'line' && pairs.length < 2) throw new Error('Enter at least two points for a line.');
  return pairs;
}

function histogramBins(values, requested) {
  let lo = Math.min(...values), hi = Math.max(...values);
  let count = requested || Math.min(20, Math.ceil(Math.sqrt(values.length)));
  if (lo === hi) { const bump = Math.max(0.5, Math.abs(lo) * .05); lo -= bump; hi += bump; if (!requested) count = 1; }
  const width = (hi - lo) / count;
  const bins = Array.from({ length: count }, (_, i) => ({ lo: lo + width * i, hi: i + 1 === count ? hi : lo + width * (i + 1), n: 0 }));
  for (const n of values) {
    const rel = (n - lo) / (hi - lo) * count;
    const edge = Math.round(rel);
    const index = Math.abs(rel - edge) <= Number.EPSILON * count * 8 ? edge : Math.floor(rel);
    bins[Math.min(count - 1, Math.max(0, index))].n++;
  }
  return bins;
}
function statBox(values) {
  const xs = [...values].sort((a, b) => a - b);
  const q = (p) => { const i = (xs.length - 1) * p, ix = Math.floor(i); return xs[ix] + (xs[Math.ceil(i)] - xs[ix]) * (i - ix); };
  const q1 = q(.25), mid = q(.5), q3 = q(.75), iqr = q3 - q1;
  const fence1 = q1 - 1.5 * iqr, fence3 = q3 + 1.5 * iqr;
  const keep = xs.filter((n) => n >= fence1 && n <= fence3);
  return { q1, mid, q3, min: keep[0] ?? q1, max: keep.at(-1) ?? q3, outliers: xs.filter((n) => n < fence1 || n > fence3) };
}
function statDraw(parent, chart, box, color = COLORS.blue, selected = false, dashed = false) {
  let data, distribution;
  const kind = chart?.kind;
  try {
    if (isDistribution(kind)) distribution = distributionSpec(chart);
    else data = statData(kind, chart?.raw, chart?.bins);
  } catch { return; }
  const title = String(chart.title || CHARTS[kind][0]);
  const svg = el(parent, 'svg', { x: box.x, y: box.y, width: box.w, height: box.h,
    viewBox: '0 0 520 320', role: 'img', 'aria-label': title, class: 'sg-stat-tile' });
  el(svg, 'rect', { x: 1, y: 1, width: 518, height: 318, rx: 12, class: selected ? 'sg-stat-card sg-stat-active' : 'sg-stat-card' });
  const label = (x, y, str, anchor = 'middle', cls = 'sg-stat-text', attrs = {}) => el(svg, 'text', { x, y, 'text-anchor': anchor, class: cls, ...attrs }, str);
  label(260, 27, shorten(title, 56), 'middle', 'sg-stat-title');
  const line = (x1, y1, x2, y2, attrs = {}) => el(svg, 'line', { x1, y1, x2, y2, ...attrs });
  const rect = (x, y, width, height, attrs = {}) => el(svg, 'rect', { x, y, width: Math.max(0,width), height: Math.max(0,height), ...attrs });
  const tip = (node, s) => el(node, 'title', {}, s);
  const stroke = { stroke: color, 'stroke-width': 2.5 };
  const series = ['blue', 'orange', 'green', 'purple', 'red'].map((key) => COLORS[key]);
  if (distribution) {
    const { mean, spread } = distribution;
    const left = 76, right = 490, top = 52, bottom = 246;
    const x = (z) => left + (z / DISTRIBUTION_RANGE + 1) * (right - left) / 2;
    const y = (d) => bottom - d / DISTRIBUTION_TOP * (bottom - top);
    const axes = { class: 'sg-stat-axis' };
    for (const d of [0, .2, .4, .6, .8]) {
      line(left, y(d), right, y(d), { class: 'sg-stat-grid' });
      label(left - 6, y(d) + 4, statFormat(d / spread), 'end');
    }
    const tickValues = [-4, -2, 0, 2, 4].map((z) => mean + z * spread);
    let precision = 5;
    while (precision < 15 &&
      new Set(tickValues.map((v) => Number(v.toPrecision(precision)))).size < tickValues.length) precision++;
    tickValues.forEach((v, i) => {
      const pos = x(i * 2 - 4);
      line(pos, bottom, pos, bottom + 4, axes);
      label(pos, bottom + 18, String(+v.toPrecision(precision)));
    });
    const d = densityPath(distributionSamples(kind), x, y);
    el(svg, 'path', { d: d + ' L' + right + ',' + bottom + ' L' + left + ',' + bottom + ' Z',
      fill: color, 'fill-opacity': .13, 'pointer-events': 'none' });
    line(x(0), top, x(0), bottom, { class: 'sg-stat-grid', 'stroke-dasharray': '4 4' });
    el(svg, 'path', { d, fill: 'none', ...stroke, 'stroke-linecap': 'round',
      'stroke-linejoin': 'round', 'stroke-dasharray': dashed ? '7 5' : 'none', 'data-distribution': kind });
    line(left, top, left, bottom, axes); line(left, bottom, right, bottom, axes);
    if (chart.x) label((left + right) / 2, 294, shorten(chart.x, 50));
    if (chart.y) label(14, 149, shorten(chart.y, 30), 'middle', 'sg-stat-text', { transform: 'rotate(-90 14 149)' });
    return;
  }
  if (kind === 'pie') {
    const parts = data.filter(([, n]) => n > 0);
    const total = parts.reduce((n, p) => n + p[1], 0);
    const cx = 144, cy = 170, r = 104;
    let a = -Math.PI / 2;
    parts.forEach(([name, n], i) => {
      const share = n / total, to = a + share * 2 * Math.PI, fill = series[i % series.length];
      const coords = (k) => (cx + r * Math.cos(k)) + ',' + (cy + r * Math.sin(k));
      let shape;
      if (parts.length === 1) shape = el(svg, 'circle', { cx, cy, r, fill });
      else shape = el(svg, 'path', { d: 'M' + cx + ',' + cy + ' L' + coords(a) + ' A' + r + ',' + r + ' 0 ' + (share > .5 ? 1 : 0) + ' 1 ' + coords(to) + ' Z', class: 'sg-stat-slice', fill });
      tip(shape, name + ': ' + statFormat(n));
      const y = 62 + i * 19;
      rect(274, y - 10, 10, 10, { fill, rx: 2 });
      label(291, y, shorten(name, 20), 'start');
      label(501, y, statFormat(share * 100) + '%', 'end');
      a = to;
    });
    return;
  }
  const left = kind === 'horizontal' ? 104 : 66, right = 490, top = 50, bottom = kind === 'box' ? 242 : 246;
  const span = (a, b) => a === b ? [a - Math.max(.5, Math.abs(a) * .05), b + Math.max(.5, Math.abs(b) * .05)] : [a, b];
  let xd, yd, bins, boxStats;
  if (grouped(kind)) {
    bins = histogramBins(data, Number(chart.bins) || 0);
    xd = [bins[0].lo, bins.at(-1).hi];
    yd = [0, kind === 'cumulative' ? data.length : Math.max(...bins.map((b) => b.n), 1)];
  } else if (kind === 'box') {
    boxStats = statBox(data);
    xd = span(Math.min(...data), Math.max(...data));
    yd = [0, 1];
  } else if (kind === 'bar') {
    xd = [0, data.length]; const vs = data.map((p) => p[1]); yd = span(Math.min(0, ...vs), Math.max(0, ...vs));
    if (vs.every((n) => n === 0)) yd = [0, 1];
  } else if (kind === 'horizontal') {
    yd = [0, data.length]; const vs = data.map((p) => p[1]); xd = span(Math.min(0, ...vs), Math.max(0, ...vs));
    if (vs.every((n) => n === 0)) xd = [0, 1];
  } else {
    xd = span(Math.min(...data.map((p) => p[0])), Math.max(...data.map((p) => p[0])));
    yd = span(Math.min(...data.map((p) => p[1])), Math.max(...data.map((p) => p[1])));
  }
  const x = (v) => left + (v - xd[0]) / (xd[1] - xd[0]) * (right - left);
  const y = (v) => bottom - (v - yd[0]) / (yd[1] - yd[0]) * (bottom - top);
  const grid = { class: 'sg-stat-grid' }, axes = { class: 'sg-stat-axis' };
  line(left, bottom, right, bottom, axes);
  if (kind !== 'box') line(left, top, left, bottom, axes);
  const ticks = (d, integer = false) => {
    const steps = integer ? Math.min(4, d[1]) : 4;
    return Array.from({ length: steps + 1 }, (_, i) => {
      const value = i === steps ? d[1] : d[0] + (d[1] - d[0]) * i / steps;
      return integer ? Math.round(value) : value;
    });
  };
  if (kind === 'bar') {
    const step = Math.max(1, Math.ceil(data.length / 8));
    data.forEach(([name], i) => {
      if (i % step === 0) label(x(i + .5), bottom + 17, shorten(name, Math.max(3, Math.floor(64 / Math.min(8, data.length)))));
    });
  } else for (const value of ticks(xd)) {
    const px = x(value);
    if (Number.isFinite(px)) {
      line(px, bottom, px, bottom + 4, axes);
      label(px, bottom + 17, statFormat(value));
    }
  }
  if (kind === 'horizontal') {
    const step = Math.max(1, Math.ceil(data.length / 12));
    data.forEach(([name], i) => { if (i % step === 0) label(left - 7, y(data.length - i - .5) + 4, shorten(name, 13), 'end'); });
  } else if (kind !== 'box') for (const value of ticks(yd, grouped(kind))) {
    line(left, y(value), right, y(value), grid);
    label(left - 7, y(value) + 4, statFormat(value), 'end');
  }
  if (chart.x) label((left + right) / 2, 294, shorten(chart.x, 50));
  if (chart.y) {
    const cy = (top + bottom) / 2;
    label(16, cy, shorten(chart.y, 30), 'middle', 'sg-stat-text', { transform: 'rotate(-90 16 ' + cy + ')' });
  }
  const fill = { fill: color, 'fill-opacity': .68 };
  if (kind === 'bar') {
    line(left, y(0), right, y(0), axes);
    data.forEach(([name, n], i) => tip(rect(x(i + .12), Math.min(y(0), y(n)), x(i + .88) - x(i + .12), Math.abs(y(n) - y(0)), fill), name + ': ' + statFormat(n)));
  } else if (kind === 'horizontal') {
    line(x(0), top, x(0), bottom, axes);
    data.forEach(([name, n], i) => { const k = data.length - i; tip(rect(Math.min(x(0), x(n)), y(k - .12), Math.abs(x(n) - x(0)), y(k - .88) - y(k - .12), fill), name + ': ' + statFormat(n)); });
  } else if (kind === 'histogram') {
    bins.forEach((b, i) => tip(rect(x(b.lo), y(b.n), x(b.hi) - x(b.lo), y(0) - y(b.n), { ...fill, class: 'sg-stat-bin' }), '[' + statFormat(b.lo) + ', ' + statFormat(b.hi) + (i === bins.length - 1 ? ']' : ')') + ': ' + b.n));
  } else if (kind === 'box') {
    const b = boxStats, my = (top + bottom) / 2;
    line(x(b.min), my, x(b.max), my, stroke);
    for (const v of [b.min, b.max]) line(x(v), my - 11, x(v), my + 11, stroke);
    tip(rect(x(b.q1), my - 26, x(b.q3) - x(b.q1), 52, { ...fill, ...stroke }), 'Q1 ' + statFormat(b.q1) + ' • Median ' + statFormat(b.mid) + ' • Q3 ' + statFormat(b.q3));
    line(x(b.mid), my - 26, x(b.mid), my + 26, stroke);
    for (const v of b.outliers) tip(el(svg,'circle',{cx:x(v),cy:my,r:3.5,fill:color}), 'Outlier: ' + statFormat(v));
  } else {
    let points = data;
    if (kind === 'polygon') points = bins.map((b) => [(b.lo + b.hi) / 2, b.n]);
    if (kind === 'cumulative') {
      let running = 0;
      points = [[bins[0].lo, 0], ...bins.map((b) => [b.hi, running += b.n])];
    }
    if (kind === 'line') points = [...points].sort((a, b) => a[0] - b[0]);
    if (kind !== 'scatter') el(svg, 'polyline', { points: points.map(([a,b]) => x(a) + ',' + y(b)).join(' '), fill: 'none', ...stroke, 'stroke-dasharray': dashed ? '7 5' : 'none', 'stroke-linejoin': 'round' });
    for (const [a,b] of points) tip(el(svg, 'circle', { cx: x(a), cy: y(b), r: kind === 'scatter' ? 4.2 : 3.4, fill: color }), statFormat(a) + ', ' + statFormat(b));
  }
}

const isShape = (it) => !!it && (isChart(it) || it.type === 'distribution' || SHAPES.some(([type]) => type === it.type));
const DEFAULT_LABEL_SIZE = 15;
const MIN_FONT_SIZE = 8, MAX_FONT_SIZE = 72;
const clampFontSize = (n) => Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(n)));
const fontSizeOf = (n, fallback) => typeof n === 'number' && Number.isFinite(n) ? clampFontSize(n) : fallback;
const fontAttrs = (n, fallback) => Number.isFinite(n) ? { 'font-size': fontSizeOf(n, fallback) + 'px', style: 'font-size:' + fontSizeOf(n, fallback) + 'px' } : {};
const supportsFontSize = (it) => !!it && (it.type === 'text' || !!it.label || isVenn(it));
const shapePoint = ({ x, y }) => ({ x, y }); // Snaps when placed, without attaching to a different object.

function shapeCorner(view, type, a, b) {
  if (type !== 'circle' && type !== 'square') return shapePoint(b);
  const s = scales(view), x = s.X(a.x), y = s.Y(a.y);
  const dx = s.X(b.x) - x, dy = s.Y(b.y) - y;
  const signX = dx < 0 || (dx === 0 && x >= W - PAD) ? -1 : 1;
  const signY = dy < 0 || (dy === 0 && y >= H - PAD) ? -1 : 1;
  const roomX = signX < 0 ? x - PAD : W - PAD - x;
  const roomY = signY < 0 ? y - PAD : H - PAD - y;
  const size = Math.max(0, Math.min(Math.max(Math.abs(dx), Math.abs(dy)), roomX, roomY));
  return { x: s.ix(x + signX * size), y: s.iy(y + signY * size) };
}

function shapeBounds(s, a, b) {
  const ax = s.X(a.x), ay = s.Y(a.y), bx = s.X(b.x), by = s.Y(b.y);
  return { x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(ax - bx), h: Math.abs(ay - by) };
}

// Fit circles to the drag box without turning them into ellipses.
function vennLayout(box, type) {
  const three = type === 'venn3';
  const gap = 1.08, drop = three ? gap * Math.sqrt(3) / 2 : 0;
  const r = Math.min(box.w / (2 + gap), box.h / (2 + drop));
  const x = box.x + box.w / 2, y = box.y + box.h / 2 - drop * r / 2;
  const circles = [
    { cx: x - gap * r / 2, cy: y, r, lx: x - (gap / 2 + .6) * r, ly: y, name: 'A', color: 'blue' },
    { cx: x + gap * r / 2, cy: y, r, lx: x + (gap / 2 + .6) * r, ly: y, name: 'B', color: 'red' },
  ];
  if (three) circles.push({ cx: x, cy: y + drop * r, r, lx: x, ly: y + (drop + .62) * r, name: 'C', color: 'green' });
  return circles;
}

const ARROW_TYPES = ['arrow', 'curvedArrow', 'doubleArrow', 'doubleCurvedArrow'];
const isDoubleArrow = it => ['doubleArrow','doubleCurvedArrow'].includes(it?.type);
const isCurvedArrow = it => ['curvedArrow','doubleCurvedArrow'].includes(it?.type);
const isCurved = (it) => it?.type === 'curve' || isCurvedArrow(it);
const isPath = (it) => isCurved(it) || it?.type === 'fill';
const endpoints = (it) => (isPath(it) ? it.pts : it.type === 'line' || ARROW_TYPES.includes(it.type) || isShape(it) ? [it.a, it.b] : []);

const validPoint = p=>p && Number.isFinite(p.x)&&Number.isFinite(p.y);
const knownItem = it=>it && typeof it.id==='string' && (['point','text','pen','line','curve','fill',...ARROW_TYPES].includes(it.type)||isShape(it));
let selectionClipboard = null;
let clipboardWrite = Promise.resolve(false);
function selectionSnapshot(data, ids) {
  const chosen=new Set(ids), items=data.items.filter(it=>chosen.has(it.id)).map(it=>clone(it));
  for(const it of items)for(const p of endpoints(it)){
    if(!p)continue;
    if(p.ref){const q=resolve(data,p);p.x=q.x;p.y=q.y;if(!chosen.has(p.ref))delete p.ref;}
  }
  return {kind:'sketchgraph-selection',version:1,items};
}
function validSnapshot(raw) {
  if(!raw || raw.kind!=='sketchgraph-selection'||raw.version!==1||!Array.isArray(raw.items)||!raw.items.length||raw.items.length>2000)return false;
  const ids=new Set(raw.items.map(it=>it?.id));if(ids.size!==raw.items.length)return false;
  const safeId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(id);
  if([...ids].some(id=>!safeId(id)))return false;
  return raw.items.every(it=>{
    if(!knownItem(it)|| (it.label!==undefined&&typeof it.label!=='string') || (it.color!==undefined&&typeof it.color!=='string'))return false;
    if(isChart(it)&&(!it.chart||!Object.hasOwn(CHARTS,it.chart.kind)))return false;
    if(it.type==='distribution'&&!isDistribution(it.preset))return false;
    if(['point','text'].includes(it.type))return validPoint(it);
    if(it.type==='pen')return Array.isArray(it.pts)&&it.pts.length>1&&it.pts.length<=10000&&it.pts.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite));
    const pts=endpoints(it);return Array.isArray(pts)&&pts.length>1&&pts.length<=10000&&pts.every(p=>validPoint(p)&&(!p.ref||ids.has(p.ref)));
  });
}
function parseSelection(text) {
  if(typeof text!=='string'||text.length>2e6)return null;
  try{const p=JSON.parse(text);return validSnapshot(p)?p:null;}catch{return null;}
}
function freshCopies(snapshot,data,offset=1) {
  if(!validSnapshot(snapshot))return [];
  const items=clone(snapshot.items), used=new Set(data.items.map(it=>it.id)), map=new Map();
  for(const it of items){let id;do{id=uid();}while(used.has(id));used.add(id);map.set(it.id,id);it.id=id;}
  const v=data.view;
  let dx=(v.xmax-v.xmin)*.035*offset,dy=-(v.ymax-v.ymin)*.045*offset;
  const ps=items.flatMap(it=>it.type==='pen'?it.pts.map(([x,y])=>({x,y})):['point','text'].includes(it.type)?[it]:endpoints(it));
  const xs=ps.filter(validPoint).map(p=>p.x),ys=ps.filter(validPoint).map(p=>p.y);
  const fit=(min,max,lo,hi,d)=>max-min<=hi-lo?Math.max(lo-min,Math.min(hi-max,d)):d;
  if(xs.length){const extremes=a=>a.reduce(([lo,hi],v)=>[Math.min(lo,v),Math.max(hi,v)],[Infinity,-Infinity]);dx=fit(...extremes(xs),v.xmin,v.xmax,dx);dy=fit(...extremes(ys),v.ymin,v.ymax,dy);}
  for(const it of items){
    if(it.type==='pen')it.pts=it.pts.map(([x,y])=>[x+dx,y+dy]);
    else for(const p of ['point','text'].includes(it.type)?[it]:endpoints(it)){
      p.x+=dx;p.y+=dy;if(p.ref){if(map.has(p.ref))p.ref=map.get(p.ref);else delete p.ref;}
    }
  }
  return items;
}

function rotatePixel(p,c,degrees) {
  const t=degrees*Math.PI/180,x=p[0]-c[0],y=p[1]-c[1];
  return [c[0]+x*Math.cos(t)-y*Math.sin(t),c[1]+x*Math.sin(t)+y*Math.cos(t)];
}
const itemScale = it => Number.isFinite(it?.visualScale) && it.visualScale > 0 ? Math.max(.02, Math.min(50,it.visualScale)) : 1;
function itemScreenPoints(data,it) {
  const s=scales(data.view),size=itemScale(it);
  let points=[],anchor=null,center=null,shapeAngle=0,centered=false;
  if(['point','text'].includes(it.type)){
    if(!validPoint(it))return [];
    const x=s.X(it.x),y=s.Y(it.y),radius=it.type==='point'?5*size:0;
    points=[[x-radius,y-radius],[x+radius,y+radius]];
    anchor=[x+(it.type==='point'?9*size:0),y-(it.type==='point'?9*size:0)];
  } else if(isShape(it)&&validPoint(it.a)&&validPoint(it.b)){
    const b=shapeBounds(s,it.a,it.b);center=[b.x+b.w/2,b.y+b.h/2];shapeAngle=it.angle||0;centered=true;
    points=[[b.x,b.y],[b.x+b.w,b.y],[b.x+b.w,b.y+b.h],[b.x,b.y+b.h]];
    anchor=center;
  } else {
    try{points=polyline(data,it).filter(p=>p.every(Number.isFinite));}catch{return [];}
    if(!points.length)return [];
    if(ARROW_TYPES.includes(it.type)){
      const heads=[arrowheadPoints(points,size)];
      if(isDoubleArrow(it))heads.push(arrowheadPoints([...points].reverse(),size));
      const end=points.at(-1);anchor=[end[0]+6*size,end[1]-6*size];
      points=[...points,...heads.filter(Boolean).flat()];
    } else if(it.type==='fill'){
      centered=true;anchor=[0,1].map(n=>points.reduce((sum,p)=>sum+p[n],0)/points.length);
    } else {const end=points.at(-1);anchor=[end[0]+6*size,end[1]-6*size];}
  }
  if(it.label&&anchor){
    const fs=fontSizeOf(it.fontSize,DEFAULT_LABEL_SIZE)*size,lines=String(it.label).split('\n');
    const x=anchor[0]+(it.dx||0),y=anchor[1]+(it.dy||0);
    const w=Math.max(...lines.map(a=>Array.from(a).length))*fs*.64,h=fs*(1+(lines.length-1)*1.25);
    const l=centered?x-w/2:x;
    for(const p of [[l,y-fs],[l+w,y-fs],[l+w,y+h-fs],[l,y+h-fs]])points.push(rotatePixel(p,[x,y],it.rot||0));
  }
  return center?points.map(p=>rotatePixel(p,center,shapeAngle)):points;
}
function selectionBounds(data,ids){
  const set=new Set(ids), points=data.items.filter(it=>set.has(it.id)).flatMap(it=>itemScreenPoints(data,it));
  if(!points.length)return null;
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const [l,r]=xs.reduce(([l,r],v)=>[Math.min(l,v),Math.max(r,v)],[Infinity,-Infinity]);
  const [t,b]=ys.reduce(([t,b],v)=>[Math.min(t,v),Math.max(b,v)],[Infinity,-Infinity]);
  return {l,r,t,b,c:[(l+r)/2,(t+b)/2]};
}
function translateSelectionData(before, ids, dx, dy) {
  const next = clone(before), set = new Set(ids);
  if (!dx && !dy) return next;
  for (const it of next.items) {
    if (!set.has(it.id)) continue;
    const original = before.items.find(i => i.id === it.id);
    if (it.type === 'pen') {
      it.pts = original.pts.map(([x,y]) => [x+dx,y+dy]);
      continue;
    }
    const current = ['point','text'].includes(it.type) ? [it] : endpoints(it);
    const sources = ['point','text'].includes(it.type) ? [original] : endpoints(original);
    current.forEach((point,i) => {
      const source = sources[i] && resolve(before,sources[i]);
      if (!point || !validPoint(source)) return;
      point.x = source.x+dx; point.y = source.y+dy;
      if (point.ref && !set.has(point.ref)) delete point.ref;
    });
  }
  return next;
}

// A selection frame has an independent handle at every corner. Padding
// leaves existing point/shape editing handles accessible, even for a line.
function resizeFrame(bounds) {
  const {c}=bounds, hw=Math.max(12,(bounds.r-bounds.l)/2+9),hh=Math.max(12,(bounds.b-bounds.t)/2+9);
  const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
  const l=clamp(c[0]-hw,8,W-32), r=clamp(c[0]+hw,l+24,W-8);
  const t=clamp(c[1]-hh,8,H-32), b=clamp(c[1]+hh,t+24,H-8);
  return {l,r,t,b};
}
function resizeCorners(frame) {
  return [[frame.l,frame.t],[frame.r,frame.t],[frame.r,frame.b],[frame.l,frame.b]];
}
function resizeSelectionData(before,ids,pivot,factor) {
  if(!Number.isFinite(factor)||factor<=0)return clone(before);
  const next=clone(before),set=new Set(ids),s=scales(before.view);
  const pos=p=>({x:s.ix(pivot[0]+(s.X(p.x)-pivot[0])*factor),y:s.iy(pivot[1]+(s.Y(p.y)-pivot[1])*factor)});
  if(Math.abs(factor-1)<1e-10)return next;
  for(const it of next.items.filter(i=>set.has(i.id))){
    const orig=before.items.find(i=>i.id===it.id);
    if(it.type==='pen'){
      it.pts=orig.pts.map(([x,y])=>{const p=pos({x,y});return [p.x,p.y];});
    } else {
      const ps=['point','text'].includes(it.type)?[it]:endpoints(it),os=['point','text'].includes(it.type)?[orig]:endpoints(orig);
      ps.forEach((p,i)=>{const source=resolve(before,os[i]);if(!validPoint(source))return;
        const z=pos(source);p.x=z.x;p.y=z.y;if(p.ref&&!set.has(p.ref))delete p.ref;
      });
    }
    it.visualScale=itemScale(orig)*factor;
    if(Number.isFinite(orig.dx))it.dx=orig.dx*factor;
    if(Number.isFinite(orig.dy))it.dy=orig.dy*factor;
  }
  return next;
}
// Projection onto the original corner diagonal enforces uniform scale at
// unequal axis ranges. The opposite corner remains fixed. No axis flips.
function resizeFactor(start,pivot,delta,before,ids) {
  const dx=start[0]-pivot[0],dy=start[1]-pivot[1],den=dx*dx+dy*dy;
  if(!den)return 1;
  const raw=1+(delta[0]*dx+delta[1]*dy)/den;
  let lo=.02,hi=50;
  for(const it of before.items.filter(i=>ids.includes(i.id))){
    lo=Math.max(lo,.02/itemScale(it));hi=Math.min(hi,50/itemScale(it));
  }
  return Math.max(lo,Math.min(hi,raw));
}
function rotateSelectionData(before,ids,pivot,degrees) {
  const next=clone(before),set=new Set(ids),s=scales(before.view);
  const pos=p=>{const z=rotatePixel([s.X(p.x),s.Y(p.y)],pivot,degrees);return {x:s.ix(z[0]),y:s.iy(z[1])};};
  const normal=a=>((a+180)%360+360)%360-180;
  for(const it of next.items.filter(i=>set.has(i.id))){
    const orig=before.items.find(i=>i.id===it.id);
    if(isShape(it)&&validPoint(orig.a)&&validPoint(orig.b)){
      const center={x:(orig.a.x+orig.b.x)/2,y:(orig.a.y+orig.b.y)/2},mid=pos(center);
      for(const p of [it.a,it.b]){p.x+=mid.x-center.x;p.y+=mid.y-center.y;}
      it.angle=normal((orig.angle||0)+degrees);
    }else if(it.type==='pen'){
      it.pts=orig.pts.map(([x,y])=>{const p=pos({x,y});return [p.x,p.y];});
    }else {
      const ps=['point','text'].includes(it.type)?[it]:endpoints(it), os=['point','text'].includes(it.type)?[orig]:endpoints(orig);
      ps.forEach((p,i)=>{const source=resolve(before,os[i]);if(!validPoint(source))return;const z=pos(source);p.x=z.x;p.y=z.y;if(p.ref&&!set.has(p.ref))delete p.ref;});
      if(it.label)it.rot=normal((orig.rot||0)+degrees);
    }
  }
  return next;
}

/* A pure rotation preserves scale. If it would clip a group that still fits
   on the finite drawing surface, translate it just enough to keep it visible. */
function keepRotatedSelectionVisible(data,ids) {
  const b=selectionBounds(data,ids);if(!b)return data;
  const shift=(lo,hi,max)=>hi-lo<=max-16?Math.max(8-lo,Math.min(max-8-hi,0)):0;
  const dx=shift(b.l,b.r,W),dy=shift(b.t,b.b,H);if(!dx&&!dy)return data;
  const sc=scales(data.view),ux=sc.ix(dx)-sc.ix(0),uy=sc.iy(dy)-sc.iy(0),set=new Set(ids);
  for(const it of data.items.filter(i=>set.has(i.id))){
    if(it.type==='pen')it.pts=it.pts.map(([x,y])=>[x+ux,y+uy]);
    else for(const p of ['point','text'].includes(it.type)?[it]:endpoints(it)){if(validPoint(p)){p.x+=ux;p.y+=uy;}}
  }
  return data;
}

/* Screen-space polyline for any stroke (curves are Catmull-Rom splines). */
function polyline(data, it) {
  const s = scales(data.view);
  const src = it.type === 'pen' ? it.pts.map((p) => ({ x: p[0], y: p[1] })) : endpoints(it).map((p) => resolve(data, p));
  const P = src.map((p) => [s.X(p.x), s.Y(p.y)]);
  if (!isCurved(it) || P.length < 3) return P;
  const out = [P[0]];
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i - 1] || P[i], b = P[i], c = P[i + 1], d = P[i + 2] || c;
    for (let k = 1; k <= 20; k++) {
      const t = k / 20;
      out.push([0, 1].map((n) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t * t * t)));
    }
  }
  return out;
}

// Follow the last visible part of the spline, not the start-to-end chord.
function arrowheadPoints(points, size=1) {
  const end = points.at(-1);
  if (!end) return null;
  for (let i = points.length - 2; i >= 0; i--) {
    const dx = end[0] - points[i][0], dy = end[1] - points[i][1];
    if (Math.hypot(dx, dy) < .01) continue;
    const theta = Math.atan2(dy, dx);
    const wing = (angle) => [end[0] - 13 * size * Math.cos(theta + angle), end[1] - 13 * size * Math.sin(theta + angle)];
    return [end, wing(.42), wing(-.42)];
  }
  return null;
}

function intersections(data) {
  const strokes = data.items.filter((i) => ['line', 'curve', ...ARROW_TYPES].includes(i.type)).map((i) => polyline(data, i));
  // the axes count too, so corners snap where a line meets them
  const v = data.view, s = scales(v);
  const x0 = s.X(Math.min(Math.max(0, v.xmin), v.xmax)), y0 = s.Y(Math.min(Math.max(0, v.ymin), v.ymax));
  strokes.push([[PAD, y0], [W - PAD, y0]], [[x0, H - PAD], [x0, PAD]]);
  const out = [];
  for (let a = 0; a < strokes.length; a++) for (let b = a + 1; b < strokes.length; b++) {
    const A = strokes[a], B = strokes[b];
    for (let i = 1; i < A.length; i++) for (let j = 1; j < B.length; j++) {
      const [x1, y1] = A[i - 1], [x2, y2] = A[i], [x3, y3] = B[j - 1], [x4, y4] = B[j];
      const den = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3);
      if (Math.abs(den) < 1e-9) continue;
      const t = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / den;
      const u = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / den;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) out.push([x1 + t * (x2 - x1), y1 + t * (y2 - y1)]);
    }
  }
  return out;
}

/* ---------- drawing ---------- */
function el(parent, tag, attrs = {}, text) {
  const n = parent.ownerDocument.createElementNS(NS, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  if (text !== undefined) n.textContent = text;
  parent.appendChild(n);
  return n;
}

// Keep plotted coordinates finite. Infinite ends describe continuation, not a scale value.
function axisTicks(min, max, step) {
  if (!Number.isFinite(step) || step <= 0 || !Number.isFinite(max - min)) return [];
  const epsilon = Math.min(step * 1e-8, (max - min) * 1e-8);
  const first = Math.ceil((min - epsilon) / step);
  if (!Number.isSafeInteger(first)) return [];
  const result = [];
  for (let i = 0; i <= 100 && Number.isSafeInteger(first + i); i++) {
    const value = (first + i) * step;
    if (!Number.isFinite(value) || value > max + epsilon) break;
    if (value >= min - epsilon) result.push(Number(value.toPrecision(14)) || 0);
  }
  return [...new Set(result)];
}

function draw(svg, data, selected = []) {
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  const v = data.view, s = scales(v);
  const tickSize = Number.isFinite(v.axisFontSize) ? Math.max(7, Math.round(fontSizeOf(v.axisFontSize, 14) * 11 / 14)) : null;
  const titles = fontAttrs(v.axisFontSize, 14);
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const step = v.step > 0 && (v.xmax - v.xmin) / v.step <= 100 && (v.ymax - v.ymin) / v.step <= 100 ? v.step : Math.max(v.xmax - v.xmin, v.ymax - v.ymin) / 10;
  const x0 = Math.min(Math.max(0, v.xmin), v.xmax), y0 = Math.min(Math.max(0, v.ymin), v.ymax);
  const spacing = (requested, min, max) =>
    Number.isFinite(requested) && requested > 0 && (max - min) / requested <= 100 ? requested : step;
  const xStep = spacing(v.xTickStep, v.xmin, v.xmax), yStep = spacing(v.yTickStep, v.ymin, v.ymax);
  const xEnds = [[v.xmin, v.xNegInfinity, '−∞', -1], [v.xmax, v.xPosInfinity, '+∞', 1]];
  const textStyle = tickSize ? { style: 'font-size:' + tickSize + 'px' } : {};
  const nearInfiniteEnd = (x) => xEnds.some(([bound, on]) => on && Math.abs(s.X(x) - s.X(bound)) < 24);
  if (v.axes !== false) {
    for (const x of axisTicks(v.xmin, v.xmax, xStep)) {
      if (v.grid) el(svg, 'line', { x1: s.X(x), x2: s.X(x), y1: PAD, y2: H - PAD, class: 'sg-grid' });
      if (v.numbers && !nearInfiniteEnd(x) && (x !== x0 || (x === 0 && v.showZero))) el(svg, 'text', { x: s.X(x), y: s.Y(y0) + 15, class: 'sg-num', 'text-anchor': 'middle', ...(tickSize ? { style: 'font-size:' + tickSize + 'px' } : {}) }, x);
    }
    for (const y of axisTicks(v.ymin, v.ymax, yStep)) {
      if (v.grid) el(svg, 'line', { x1: PAD, x2: W - PAD, y1: s.Y(y), y2: s.Y(y), class: 'sg-grid' });
      if (v.numbers && y !== y0) el(svg, 'text', { x: s.X(x0) - 7, y: s.Y(y) + 4, class: 'sg-num', 'text-anchor': 'end', ...(tickSize ? { style: 'font-size:' + tickSize + 'px' } : {}) }, y);
    }
    el(svg, 'line', { x1: PAD, x2: W - PAD + 12, y1: s.Y(y0), y2: s.Y(y0), class: 'sg-axis' });
    el(svg, 'line', { x1: s.X(x0), x2: s.X(x0), y1: H - PAD, y2: PAD - 12, class: 'sg-axis' });
    for (const [bound, on, label, direction] of xEnds) {
      if (!on) continue;
      const edge = s.X(bound), y = s.Y(y0), tip = edge + direction * 12;
      if (direction < 0) el(svg, 'line', { x1: edge, x2: tip, y1: y, y2: y, class: 'sg-axis' });
      el(svg, 'line', { x1: tip, x2: tip - direction * 6, y1: y, y2: y - 4, class: 'sg-axis' });
      el(svg, 'line', { x1: tip, x2: tip - direction * 6, y1: y, y2: y + 4, class: 'sg-axis' });
      el(svg, 'text', { x: edge, y: y + 15, class: 'sg-num', 'text-anchor': 'middle', ...textStyle }, label);
    }
    el(svg, 'text', { x: W - PAD + 12, y: Math.min(s.Y(y0) + 32, H - 6), class: 'sg-title', 'text-anchor': 'end', 'data-axis': 'xlabel', ...titles }, v.xlabel);
    el(svg, 'text', { x: s.X(x0) + 8, y: PAD - 14, class: 'sg-title', 'data-axis': 'ylabel', ...titles }, v.ylabel);
  }
  if (v.title) el(svg, 'text', { x: W / 2, y: Number.isFinite(v.axisFontSize) ? Math.max(20, Math.min(42, fontSizeOf(v.axisFontSize, 14) + 3)) : 20, class: 'sg-title sg-heading', 'text-anchor': 'middle', 'data-axis': 'title', ...titles }, v.title);

  const rank = (i) => (i.type === 'fill' ? 0 : i.type === 'point' ? 2 : 1); // areas sit under lines
  const order = [...data.items].sort((a, b) => rank(a) - rank(b));
  for (const it of order) {
    const color = COLORS[it.color] || COLORS.ink;
    const size=itemScale(it);
    const g = el(svg, 'g', { 'data-id': it.id, class: selected.includes(it.id) ? 'sg-item sg-selected' : 'sg-item',
      ...(size!==1?{style:`--sg-item-stroke:${2.4*size}px;--sg-item-halo:${4*size}px`}:{}) });
    const single = selected.length === 1 && selected[0] === it.id;
    let anchor;
    if (it.type === 'point') {
      const x = s.X(it.x), y = s.Y(it.y);
      el(g, 'circle', { cx: x, cy: y, r: Math.max(11,5*size), fill: 'transparent' });
      el(g, 'circle', { cx: x, cy: y, r: 5*size, class: 'sg-dot', style: `fill:${color}` });
      anchor = [x + 9*size, y - 9*size];
    } else if (it.type === 'text') {
      anchor = [s.X(it.x), s.Y(it.y)];
    } else if (isShape(it)) {
      if (!it.a || !it.b || ![it.a.x, it.a.y, it.b.x, it.b.y].every(Number.isFinite)) continue;
      const { x, y, w, h } = shapeBounds(s, it.a, it.b);
      const cx = x + w / 2, cy = y + h / 2;
      if (Number.isFinite(it.angle)&&it.angle) g.setAttribute('transform', `rotate(${it.angle} ${cx} ${cy})`);
      if (isChart(it)) {
        el(g, 'rect', { x, y, width: w, height: h, fill: 'transparent', 'aria-hidden': 'true' });
        statDraw(g, it.chart, { x, y, w, h }, color, selected.includes(it.id), it.dashed);
      } else if (it.type === 'distribution') {
        if (isDistribution(it.preset)) {
          const d = densityPath(distributionSamples(it.preset),
            (z) => x + (z / DISTRIBUTION_RANGE + 1) * w / 2,
            (v) => y + h * (1 - v / DISTRIBUTION_TOP));
          el(g, 'path', { d, class: 'sg-hit' });
          el(g, 'path', { d, class: 'sg-stroke', 'data-distribution': it.preset,
            style: `stroke:${color}` + (it.dashed ? ';stroke-dasharray:'+7*size+' '+6*size : '') });
        }
      } else if (isVenn(it)) {
        const circles = vennLayout({ x, y, w, h }, it.type);
        for (const { cx, cy, r, color: setColor } of circles) {
          const paint = it.color && it.color !== 'ink' ? color : COLORS[setColor];
          el(g, 'circle', { cx, cy, r, class: 'sg-venn-fill', fill: paint });
        }
        circles.forEach(({ cx, cy, r, lx, ly, name, color: setColor }, n) => {
          const paint = it.color && it.color !== 'ink' ? color : COLORS[setColor];
          if (it.id !== 'draft') el(g, 'circle', { cx, cy, r, class: 'sg-hit' });
          el(g, 'circle', { cx, cy, r, class: it.id === 'draft' ? 'sg-stroke sg-shape-ghost' : 'sg-stroke', style: `stroke:${paint}` + (it.dashed ? ';stroke-dasharray:'+7*size+' '+6*size : '') });
          const label = it.setNames?.[n] ?? name;
          if (it.id !== 'draft' && r >= 12) {
            el(g, 'text', { x: lx, y: ly, class: 'sg-label sg-venn-name', 'text-anchor': 'middle',
              'dominant-baseline': 'central', 'data-venn-name': n,
              style: `font-size:${fontSizeOf(it.fontSize, Math.min(16, Math.max(10, r / size / 2.7)))*size}px` }, label || name);
          }
        });
      } else {
        let tag = 'rect', attrs = { x, y, width: w, height: h };
        if (it.type === 'circle' || it.type === 'ellipse') {
          tag = 'ellipse'; attrs = { cx, cy, rx: w / 2, ry: h / 2 };
        } else if (it.type === 'triangle' || it.type === 'diamond') {
          tag = 'polygon';
          attrs = { points: it.type === 'triangle'
            ? `${cx},${y} ${x + w},${y + h} ${x},${y + h}`
            : `${cx},${y} ${x + w},${cy} ${cx},${y + h} ${x},${cy}` };
        }
        const filled = it.type === 'rectangle' && it.filled === true;
        if (it.id !== 'draft') el(g, tag, { ...attrs, class: 'sg-hit', ...(filled ? { style: 'fill:transparent' } : {}) });
        if (filled) el(g, tag, { ...attrs, fill: color, 'fill-opacity': 0.24, 'pointer-events': 'none' });
        el(g, tag, { ...attrs, class: it.id === 'draft' ? 'sg-stroke sg-shape-ghost' : 'sg-stroke', style: `stroke:${color}` + (it.dashed ? ';stroke-dasharray:'+7*size+' '+6*size : '') });
      }
      anchor = [cx, cy];
      if (single) endpoints(it).forEach((p, n) => {
        el(g, 'circle', { cx: s.X(p.x), cy: s.Y(p.y), r: 6, class: 'sg-handle sg-shape-handle', 'data-handle': n });
      });
    } else if (it.type === 'fill') {
      const P = polyline(data, it);
      if (!P.length) continue;
      el(g, 'polygon', { points: P.map((p) => p.join(',')).join(' '), class: it.id === 'draft' ? 'sg-area sg-ghost' : 'sg-area', style: `fill:${color}` });
      anchor = [0, 1].map((n) => P.reduce((sum, p) => sum + p[n], 0) / P.length);
      if (single) endpoints(it).forEach((p, n) => {
        const q = resolve(data, p);
        el(g, 'circle', { cx: s.X(q.x), cy: s.Y(q.y), r: 6, class: 'sg-handle', 'data-handle': n });
      });
    } else {
      const P = polyline(data, it);
      if (!P.length) continue;
      const d = 'M' + P.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L');
      el(g, 'path', { d, class: 'sg-hit' });
      el(g, 'path', { d, class: 'sg-stroke', style: `stroke:${color}` + (it.dashed ? ';stroke-dasharray:'+7*size+' '+6*size : '') });
      if (ARROW_TYPES.includes(it.type)) {
        const heads = [arrowheadPoints(P,size)];
        if (isDoubleArrow(it)) heads.push(arrowheadPoints([...P].reverse(),size));
        for (const head of heads) if (head) el(g, 'polygon', { points: head.map((p) => p.join(',')).join(' '),
          class: 'sg-arrowhead', style: `fill:${color}` });
      }
      const end = P[P.length - 1];
      anchor = [end[0] + 6*size, end[1] - 6*size];
      if (single && it.type !== 'pen') endpoints(it).forEach((p, n) => {
        const q = resolve(data, p);
        el(g, 'circle', { cx: s.X(q.x), cy: s.Y(q.y), r: 6, class: 'sg-handle', 'data-handle': n });
      });
    }
    if (it.label) {
      const x = anchor[0] + (it.dx || 0), y = anchor[1] + (it.dy || 0), rot = it.rot || 0;
      const text = el(g, 'text', { x, y, class: 'sg-label', style: `fill:${color}` + ((Number.isFinite(it.fontSize)||size!==1) ? ';font-size:' + (fontSizeOf(it.fontSize, DEFAULT_LABEL_SIZE)*size) + 'px' : '') + (it.type === 'fill' || isShape(it) ? ';text-anchor:middle' : ''), 'data-label': '1', transform: `rotate(${rot} ${x} ${y})` });
      String(it.label).split('\n').forEach((row, n) => el(text, 'tspan', { x, dy: n ? '1.25em' : 0 }, row || '\u00a0'));
      if (single) {
        const rad = (rot * Math.PI) / 180, hx = x + 32 * Math.sin(rad), hy = y - 32 * Math.cos(rad);
        el(g, 'line', { x1: x, y1: y, x2: hx, y2: hy, class: 'sg-stem' });
        el(g, 'circle', { cx: hx, cy: hy, r: 6, class: 'sg-handle sg-rotate', 'data-rotate': '1', 'data-px': x, 'data-py': y });
      }
    }
  }
}

/* ---------- editor ---------- */
const TOOLS = [
  ['select', 'Select', 'v'], ['point', 'Point', 'p'], ['line', 'Line', 'l'], ['arrow', 'Arrow', 'a'], ['curvedArrow', 'Curved Arrow', 'k'], ['doubleArrow', 'Double Arrow', ''], ['doubleCurvedArrow', 'Double Curved Arrow', ''],
  ['curve', 'Curve', 'c'], ['fill', 'Fill', 'f'], ['pen', 'Pen', 'd'], ['text', 'Text', 't'], ['erase', 'Erase', 'e'],
];
const HINTS = {
  select: 'Drag from empty space to box-select or lasso. Hold Shift to add. Drag an item to move it, or double-click to rename.',
  point: 'Click to mark a point, type its name, press Enter. Snaps to intersections.',
  line: 'Click the start, then the end (or drag). Clicking a point attaches the line to it.',
  arrow: 'Click the start, then the end (or drag).',
  curvedArrow: 'Click or tap the start, the bend, then the arrow tip. Use Select to drag the three points later.',
  doubleArrow: 'Click or drag between two ends. Both ends have arrowheads.',
  doubleCurvedArrow: 'Click the start, bend and end. Both curved ends have arrowheads.',
  curve: 'Click to add bends. Esc, Enter or double-click finishes the curve.',
  fill: 'Click each corner of the area. Click the first corner again, double-click or press Enter to fill. Pick a colour first or after.',
  pen: 'Hold and draw freehand.',
  text: 'Click where the text should go.',
  erase: 'Click one object, or hold and drag across several. Undo restores the whole swipe.',
  ...Object.fromEntries(SHAPES.map(([id, name]) => [id, `${name}: drag across the graph or click two opposite corners. Select its outline to move or resize it.`])),
};

async function copyGraph(data) {
  try {
    await navigator.clipboard.writeText(block(copyOf(data)));
    new Notice('Graph copied. Paste it into any note.');
  } catch (e) {
    new Notice('Sketch Graph could not write to the clipboard.');
  }
}

// A straight drag gives a box. A drag that turns closes as a freehand lasso.
function selectionOutline(points) {
  const a = points[0], b = points[points.length - 1];
  const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
  if (length < 1 || points.some(([x, y]) => Math.abs(dx * (y - a[1]) - dy * (x - a[0])) > 7 * length)) {
    return points;
  }
  return [a, [b[0], a[1]], b, [a[0], b[1]]];
}

function outlineContains(outline, x, y) {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [ax, ay] = outline[j], [bx, by] = outline[i];
    if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
}

class GraphEditor extends Modal {
  constructor(app, data, onSave) {
    super(app);
    this.scope = new Scope(); // Esc is handled by the editor itself
    this.data = clone(data);
    this.original = serialize(data);
    this.onSave = onSave;
    this.tool = 'select'; this.color = 'ink'; this.dashed = false; this.snap = true;
    this.selected = []; this.draft = null; this.drag = null; this.input = null; this.erasing = null; this.lasso = null;
    this.undoStack = []; this.redoStack = [];
  }

  onOpen() {
    this.graphClosed = false;
    this.graphReady = false;
    try {
      this.buildEditor();
      this.graphReady = true;
    } catch (error) {
      // Never save partially initialized data or leave an empty dialog.
      this.discard = true;
      this.graphDocument?.removeEventListener('keydown', this.keyHandler, true);
      console.error('Sketch Graph: editor initialization failed', error);
      const root = this.contentEl, doc = root.ownerDocument;
      root.textContent = '';
      const message = doc.createElement('p');
      message.textContent = 'Sketch Graph could not open the editor. Your original graph has not been changed.';
      const detail = doc.createElement('p');
      detail.textContent = String(error?.message || error);
      const close = doc.createElement('button');
      close.type = 'button'; close.textContent = 'Close';
      close.addEventListener('click', () => this.close());
      root.append(message, detail, close);
      new Notice('Sketch Graph could not open the editor. Original graph unchanged.');
    }
  }

  buildEditor() {
    this.modalEl.classList.add('sg-modal');
    const root = this.contentEl, doc = root.ownerDocument;
    root.textContent = '';
    const h = (parent, tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; parent.appendChild(n); return n; };
    const button = (parent, text, fn, title) => { const b = h(parent, 'button', '', text); b.type = 'button'; if (title) b.title = title; b.addEventListener('click', () => { this.commitInput(); fn(b); this.focusStage(); }); return b; };

    const bar = h(root, 'div', 'sg-bar');
    this.toolButtons = {};
    this.menuControllers = [];
    // Modal.doc is a read-only host getter in recent Obsidian builds.
    this.graphDocument = doc;
    for (const [id, name, key] of TOOLS) {
      if (id === 'arrow') {
        this.arrowMenu = this.makeFlyout(bar, 'Arrow', h, ARROW_TYPES.map(type => {
          const def = TOOLS.find(x=>x[0]===type);
          return { id:type, label:def[1], shortcut:def[2], choose:()=>this.setTool(type) };
        }));
        for (const id of ARROW_TYPES) this.toolButtons[id] = this.arrowMenu.items[id];
      } else if (!ARROW_TYPES.includes(id)) this.toolButtons[id] = button(bar, name, () => this.setTool(id), `Shortcut: ${key.toUpperCase()}`);
    }

    this.shapeMenu = h(bar, 'select', 'sg-shapes');
    this.shapeMenu.setAttribute('aria-label', 'Shape tool');
    h(this.shapeMenu, 'option', '', 'Shapes').value = '';
    for (const [id, name, key] of SHAPES) h(this.shapeMenu, 'option', '', `${name} (${key.toUpperCase()})`).value = id;
    this.shapeMenu.addEventListener('change', () => {
      this.commitInput();
      this.setTool(this.shapeMenu.value || 'select');
      this.focusStage();
    });

    this.chartMenu = h(bar, 'select', 'sg-chart-menu');
    this.chartMenu.setAttribute('aria-label', 'Generate Charts');
    h(this.chartMenu, 'option', '', 'Generate Charts').value = '';
    for (const [id, info] of Object.entries(CHARTS)) {
      if (!isDistribution(id)) h(this.chartMenu, 'option', '', info[0]).value = id;
    }
    const generateCurves = h(this.chartMenu, 'optgroup'); generateCurves.label = 'Distribution curves';
    for (const [id, [name]] of Object.entries(DISTRIBUTIONS)) h(generateCurves, 'option', '', name).value = id;
    this.chartMenu.addEventListener('change', () => {
      const kind = this.chartMenu.value;
      if (kind) { this.commitInput(); this.openChart(kind); }
      this.chartMenu.value = '';
    });
    const chartOption = (id,label) => ({id,label,choose:()=>this.insertChart(id)});
    this.insertChartMenu = this.makeFlyout(bar, 'Insert Charts', h, [
      ...Object.entries(CHART_TEMPLATES).filter(([id])=>!isDistribution(id)&&!isRegression(id)&&!isDerivative(id)).map(([id,name])=>chartOption(id,name)),
      {label:'Distribution curves', children:Object.entries(DISTRIBUTIONS).map(([id,[name]])=>chartOption(id,name))},
      {label:'Linear regression', children:Object.entries(REGRESSION_TEMPLATES).map(([id,name])=>chartOption(id,name))},
      {label:'Derivatives', children:Object.entries(DERIVATIVE_GROUPS).map(([label,group])=>({label,children:Object.entries(group).map(([id,name])=>chartOption(id,name))}))}
    ]);
    this.insertChartButtons = this.insertChartMenu.items;

    this.editChartButton = h(bar, 'button', 'sg-chart-edit', 'Edit chart data');
    this.editChartButton.type = 'button';
    this.editChartButton.hidden = true;
    this.editChartButton.addEventListener('click', () => {
      const [item] = this.chosen();
      if (isChart(item)) this.openChart(item.chart?.kind, item.id);
    });

    const bar2 = h(root, 'div', 'sg-bar');
    this.swatches = {};
    for (const c in COLORS) {
      const b = button(bar2, '', () => { this.color = c; this.restyle('color', c); this.render(); }, c);
      b.className = 'sg-swatch'; b.style.background = COLORS[c]; this.swatches[c] = b;
    }
    this.dashButton = button(bar2, 'Dashed', () => { this.dashed = !this.dashed; this.restyle('dashed', this.dashed); this.render(); });
    this.snapButton = button(bar2, 'Snap', () => { this.snap = !this.snap; this.render(); }, 'Shortcut: G');
    button(bar2, 'Undo', () => this.undo(), 'Ctrl/Cmd+Z');
    button(bar2, 'Redo', () => this.redo(), 'Ctrl/Cmd+Shift+Z');
    this.selectAllButton = button(bar2, 'Select all', () => this.selectAll(), 'Ctrl/Cmd+A');
    this.duplicateButton = button(bar2, 'Duplicate', () => this.duplicateSelection(), 'Ctrl/Cmd+D — duplicate selected elements');
    button(bar2, 'Delete', () => this.remove(...this.selected), 'Delete key');
    button(bar2, 'Axes', () => { this.panel.hidden = !this.panel.hidden; });

    const font = h(bar2, 'div', 'sg-font-tools');
    font.setAttribute('role', 'group');
    font.setAttribute('aria-label', 'Text size controls');
    font.title = 'In Select mode, click text or a label to change its font size';
    h(font, 'label', '', 'Font size').htmlFor = 'sg-font-' + uid();
    const fontId = font.firstElementChild.htmlFor;
    this.fontDown = button(font, '−', () => this.changeFontSize(-1, true), 'Decrease font size');
    this.fontDown.setAttribute('aria-label', 'Decrease font size');
    this.fontInput = h(font, 'input');
    this.fontInput.id = fontId;
    this.fontInput.type = 'number'; this.fontInput.min = MIN_FONT_SIZE; this.fontInput.max = MAX_FONT_SIZE; this.fontInput.step = 1;
    this.fontInput.inputMode = 'numeric';
    const commitFont = () => {
      const val = this.fontInput.value.trim();
      if (val && Number.isFinite(Number(val))) this.changeFontSize(Number(val));
      else this.refreshFontSize();
    };
    this.fontInput.addEventListener('change', commitFont);
    this.fontInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); commitFont(); this.focusStage(); }
    });
    this.fontUp = button(font, '+', () => this.changeFontSize(1, true), 'Increase font size');
    this.fontUp.setAttribute('aria-label', 'Increase font size');

    this.panel = h(root, 'div', 'sg-panel'); this.panel.hidden = true;
    this.fields = {};
    const field = (key, name, type) => {
      const l = h(this.panel, 'label', '', name), i = h(l, 'input');
      i.type = type; if (type === 'number') i.step = 'any';
      if (type === 'checkbox') i.checked = key === 'axes' ? this.data.view[key] !== false : !!this.data.view[key]; else i.value = this.data.view[key] ?? '';
      i.addEventListener('change', () => this.setView(key, type === 'checkbox' ? i.checked : type === 'number' ? parseFloat(i.value) : i.value));
      this.fields[key] = i;
    };
    field('title', 'Title', 'text'); field('xlabel', 'X name', 'text'); field('ylabel', 'Y name', 'text');
    field('axisFontSize', 'Axis / title size', 'number');
    Object.assign(this.fields.axisFontSize, { min: MIN_FONT_SIZE, max: 32, step: 1, placeholder: 'Auto' });
    for (const [k, n] of [['xmin', 'X min'], ['xmax', 'X max'], ['ymin', 'Y min'], ['ymax', 'Y max'], ['step', 'Grid step']]) field(k, n, 'number');
    field('xTickStep', 'X tick step', 'number'); field('yTickStep', 'Y tick step', 'number');
    this.fields.xTickStep.placeholder = this.fields.yTickStep.placeholder = 'Grid step';
    field('xNegInfinity', 'Left end −∞', 'checkbox'); field('xPosInfinity', 'Right end +∞', 'checkbox');
    field('showZero', 'Show X zero', 'checkbox');
    field('axes', 'Axes', 'checkbox');
    field('grid', 'Grid', 'checkbox'); field('numbers', 'Numbers', 'checkbox');

    this.makeChartForm(root, h);
    this.stage = h(root, 'div', 'sg-stage');
    this.stage.tabIndex = -1;
    this.svg = el(this.stage, 'svg', { class: 'sg-svg sg-edit' });
    const foot = h(root, 'div', 'sg-bar sg-foot');
    this.status = h(foot, 'span', 'sg-status');
    button(foot, 'Copy graph', () => copyGraph(this.data), 'Copy the whole graph, then paste it into any note');
    button(foot, 'Discard', () => { this.discard = true; this.close(); });
    button(foot, 'Save', () => this.close()).classList.add('mod-cta');

    this.svg.addEventListener('pointerdown', (e) => this.down(e));
    this.svg.addEventListener('pointermove', (e) => this.move(e));
    this.svg.addEventListener('pointerup', (e) => this.up(e));
    this.svg.addEventListener('lostpointercapture', (e) => {
      if (this.erasing?.pointer === e.pointerId) this.finishErase();
      if (this.lasso?.pointer === e.pointerId) this.finishLasso(true);
      if (this.drag?.translateSelection && this.drag.pointer === e.pointerId) this.cancelGroupMove();
      if (this.drag?.resizeSelection && this.drag.pointer === e.pointerId) this.cancelResize();
    });
    this.svg.addEventListener('pointercancel', (e) => {
      if (this.erasing?.pointer === e.pointerId) return this.finishErase(true);
      if (this.lasso?.pointer === e.pointerId) return this.finishLasso(true);
      if (this.drag?.translateSelection) { if (this.drag.pointer === e.pointerId) this.cancelGroupMove(); return; }
      if (this.drag?.resizeSelection) { if (this.drag.pointer === e.pointerId) this.cancelResize(); return; }
      if (this.drag?.rotateSelection || (this.drag && isShape(this.item(this.drag.id)))) this.data = this.drag.before;
      this.drag = null;
      if (isShape(this.draft)) this.draft = null;
      this.render();
    });
    this.keyHandler = (e) => this.key(e);
    // Obsidian delivers keys through the modal's scope, so Delete is registered there too
    for (const name of ['Delete', 'Backspace']) this.scope.register(null, name, (e) => {
      if (this.input || this.typing(e.target)) return true;
      this.remove(...this.selected);
      return false;
    });
    for (const [mods, name, action] of [[['Mod'], 'z', 'undo'], [['Mod', 'Shift'], 'z', 'redo'], [['Mod'], 'y', 'redo']]) {
      this.scope.register(mods, name, (e) => {
        if (this.input || this.typing(e.target)) return true; // normal text undo while typing
        this[action]();
        return false;
      });
    }
    this.scope.register(['Mod'], 'a', (e) => {
      if (this.input || this.typing(e.target)) return true;
      this.selectAll();
      return false;
    });
    this.scope.register(null, 'Escape', () => { if((this.menuControllers||[]).some(m=>!m.panel.hidden)){this.closeMenus();this.focusStage();}else this.escape(); return false; });
    this.scope.register(null, 'Enter', (e) => {
      if (e.shiftKey) return true; // new line
      if (this.input) { this.commitInput(); return false; }
      if (this.typing(e.target)) return true;
      if (isPath(this.draft)) { this.finishPath(); return false; }
      return true;
    });
    for (const [name,action] of [['c','copySelection'],['v','pasteSelection'],['d','duplicateSelection']]) this.scope.register(['Mod'], name, e => {
      if (e.defaultPrevented || this.input || this.typing(e.target) || this.chartDraft) return true;
      if (action!=='pasteSelection' && !this.selected.length) return true;
      this[action](); return false;
    });
    doc.addEventListener('keydown', this.keyHandler, true);
    this.setTool('select');
    this.focusStage();
  }


  makeChartForm(root, h) {
    const panel = h(root, 'form', 'sg-chart-form');
    panel.hidden = true;
    const head = h(panel, 'div', 'sg-chart-head', 'Chart settings');
    const close = h(head, 'button', '', 'Cancel');
    close.type = 'button';
    close.addEventListener('click', () => this.closeChart());
    const grid = h(panel, 'div', 'sg-chart-layout');
    const fields = h(grid, 'div', 'sg-chart-fields');
    const makeField = (name, tag, cls = '') => h(h(fields, 'label', cls, name), tag);
    const title = makeField('Title', 'input'); title.type = 'text'; title.maxLength = 100;
    const x = makeField('X axis', 'input'); x.type = 'text'; x.maxLength = 60;
    const y = makeField('Y axis', 'input'); y.type = 'text'; y.maxLength = 60;
    const bins = makeField('Bins (blank = Auto)', 'input'); bins.type = 'number'; bins.min = 1; bins.max = 40; bins.step = 1;
    const raw = makeField('Data', 'textarea', 'sg-chart-wide'); raw.rows = 5; raw.maxLength = 40000; raw.spellcheck = false;
    const mean = makeField('Mean', 'input'); mean.type = 'number'; mean.step = 'any';
    const spread = makeField('Standard deviation', 'input'); spread.type = 'number'; spread.step = 'any';
    const help = h(fields, 'div', 'sg-chart-help sg-chart-wide');
    const display = h(grid, 'div', 'sg-chart-preview');
    const preview = el(display, 'svg', { viewBox: '0 0 520 320', class: 'sg-svg', 'aria-label': 'Live chart preview' });
    const foot = h(panel, 'div', 'sg-chart-controls');
    const error = h(foot, 'span', 'sg-chart-error'); error.setAttribute('aria-live', 'polite');
    const apply = h(foot, 'button', 'mod-cta', 'Add chart'); apply.type = 'submit';
    this.chartForm = { panel, raw, title, x, y, bins, mean, spread, preview, error, help, apply };
    const read = () => ({ kind: this.chartDraft.kind, title: title.value.trim(), x: x.value.trim(), y: y.value.trim(),
      ...(isDistribution(this.chartDraft.kind) ? { mean: mean.value.trim(), spread: spread.value.trim() }
        : { bins: bins.value.trim(), raw: raw.value.trim() }) });
    panel.addEventListener('input', () => this.chartPreview(read()));
    panel.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!this.chartDraft) return;
      const model = read();
      if (!this.chartPreview(model)) return;
      const existing = this.item(this.chartDraft.id);
      if (existing) {
        if (JSON.stringify(existing.chart) !== JSON.stringify(model)) { this.checkpoint(); existing.chart = model; }
        this.selected = [existing.id];
      } else {
        const s = scales(this.data.view);
        if (this.color === 'ink') this.color = 'blue';
        const count = this.data.items.filter(isChart).length;
        const shift = (count % 5) * 9;
        const it = this.add({ type: 'chart', chart: model, a: { x: s.ix(106 + shift), y: s.iy(67 + shift) },
          b: { x: s.ix(614 + shift), y: s.iy(391 + shift) }, label: '' });
        this.selected = [it.id];
      }
      this.closeChart(); this.render();
    });
  }

  /* Real hover submenus, with click/tap and keyboard-friendly buttons. */
  makeFlyout(parent, label, h, options) {
    const wrap=h(parent,'div','sg-flyout'); wrap.setAttribute('data-sg-menu','1');
    const trigger=h(wrap,'button','sg-flyout-trigger',label+' ▾'); trigger.type='button';
    trigger.setAttribute('aria-label',label);trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-haspopup','true');
    const panel=h(wrap,'div','sg-flyout-panel');panel.hidden=true;
    const items={}, groups=[];
    const collapse=group=>{group.panel.hidden=true;group.button.setAttribute('aria-expanded','false');group.children.forEach(collapse);};
    const closeGroups=(except=null)=>{for(const group of groups)if(group!==except)collapse(group);};
    const close=()=>{panel.hidden=true;trigger.setAttribute('aria-expanded','false');closeGroups();};
    const open=()=>{for(const m of this.menuControllers)if(m!==ctl)m.close();panel.hidden=false;trigger.setAttribute('aria-expanded','true');
      if(panel.getBoundingClientRect){panel.style.left='0';panel.style.right='auto';const b=panel.getBoundingClientRect(),w=wrap.ownerDocument.defaultView?.innerWidth||W;if(b.right>w-12){panel.style.left='auto';panel.style.right='0';}}};
    const ctl={wrap,trigger,panel,items,close,open};this.menuControllers.push(ctl);
    const renderOptions=(container,defs,siblings,depth=0)=>{
      const closeSiblings=(except=null)=>{for(const g of siblings)if(g!==except)collapse(g);};
      for(const o of defs){
        if(!o.children){
          const b=h(container,'button','sg-flyout-item',o.label);b.type='button';
          if(o.shortcut)b.title='Shortcut: '+o.shortcut.toUpperCase();
          items[o.id]=b;b.addEventListener('click',()=>{close();this.commitInput();o.choose();this.focusStage();});
          b.addEventListener('mouseenter',()=>closeSiblings());
          continue;
        }
        const groupWrap=h(container,'div','sg-flyout-group');
        const b=h(groupWrap,'button','sg-flyout-item sg-flyout-group-button',o.label+(depth?' ▾':' ›'));
        b.type='button';b.setAttribute('aria-expanded','false');b.setAttribute('aria-haspopup','true');
        // Second-level categories expand within the scrollable first submenu, avoiding clipped flyouts.
        const sub=h(groupWrap,'div',depth?'sg-flyout-subpanel sg-flyout-inline':'sg-flyout-subpanel');sub.hidden=true;
        const group={panel:sub,button:b,children:[]};siblings.push(group);
        const expand=()=>{closeSiblings(group);sub.hidden=false;b.setAttribute('aria-expanded','true');
          if(!depth&&sub.getBoundingClientRect){const w=wrap.ownerDocument.defaultView?.innerWidth||W;if(w>700){
            sub.style.left='100%';sub.style.right='auto';const box=sub.getBoundingClientRect();if(box.right>w-12){sub.style.left='auto';sub.style.right='100%';}}}};
        groupWrap.addEventListener('mouseenter',expand);
        b.addEventListener('click',expand);
        b.addEventListener('pointerup',e=>{if(e.pointerType==='touch')expand();});
        b.addEventListener('keydown',e=>{if(e.key==='ArrowRight'||e.key==='ArrowDown'){e.preventDefault();expand();sub.firstElementChild?.focus();}});
        renderOptions(sub,o.children,group.children,depth+1);
      }
    };
    renderOptions(panel,options,groups);
    wrap.addEventListener('mouseenter',open);
    wrap.addEventListener('mouseleave',()=>{if(!wrap.contains?.(wrap.ownerDocument.activeElement))close();});
    wrap.addEventListener('focusout',e=>{if(!wrap.contains?.(e.relatedTarget))close();});
    trigger.addEventListener('click',open);
    // Some mobile WebViews suppress the first synthetic click after dragging.
    // Opening is idempotent, so direct touch pointer-up is safe as well.
    trigger.addEventListener('pointerup',e=>{if(e.pointerType==='touch')open();});
    trigger.addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();open();panel.firstElementChild?.focus();}});
    return ctl;
  }

  closeMenus(){for(const m of this.menuControllers||[])m.close();}

  insertChart(kind) {
    const color = this.color === 'ink' ? 'blue' : this.color;
    const shapes = chartTemplate(kind, this.data.view, color);
    if (!shapes.length) return;
    this.setTool('select');
    this.checkpoint();
    // Only a new empty drawing gets its redundant background axes hidden. Existing sketches keep their view.
    if (isDerivative(kind) && this.data.items.length===0) { this.data.view.axes=false; if(this.fields?.axes)this.fields.axes.checked=false; }
    this.data.items.push(...shapes);
    this.selected = isRegression(kind)||isDerivative(kind) ? shapes.map(it=>it.id) : [shapes[0].id];
    this.render();
  }

  openChart(kind, id = null) {
    const def = CHARTS[kind];
    if (!def) return;
    this.setTool('select');
    const f = this.chartForm;
    const m = this.item(id)?.chart || { kind, raw: def[2], title: def[0], x: def[3], y: def[4], bins: '' };
    this.chartDraft = { kind, id };
    f.title.value = m.title || ''; f.x.value = m.x || ''; f.y.value = m.y || '';
    const distribution = isDistribution(kind);
    f.bins.value = m.bins || ''; f.raw.value = m.raw || '';
    f.mean.value = m.mean ?? '0'; f.spread.value = m.spread ?? '1';
    f.mean.parentElement.hidden = f.spread.parentElement.hidden = !distribution;
    f.raw.parentElement.hidden = distribution;
    f.bins.parentElement.hidden = !grouped(kind);
    f.x.parentElement.hidden = kind === 'pie';
    f.y.parentElement.hidden = ['pie', 'box'].includes(kind);
    f.help.textContent = def[1] + (distribution ? '. Preview spans ±4 standard deviations from the mean.'
      : univariate(kind) ? '.' : '. Tabs from a spreadsheet also work. Leave out the header row.');
    f.apply.textContent = id ? 'Apply changes' : 'Add chart';
    f.panel.hidden = false;
    this.chartPreview(distribution ? { ...m, mean: f.mean.value, spread: f.spread.value } : m);
    (distribution ? f.mean : f.raw).focus();
    f.panel.scrollIntoView({ block: 'nearest' });
  }

  closeChart() {
    this.chartForm.panel.hidden = true; this.chartDraft = null; this.chartMenu.value = '';
    this.focusStage();
  }

  chartPreview(model) {
    const f = this.chartForm;
    f.preview.textContent = '';
    try {
      if (isDistribution(model.kind)) distributionSpec(model);
      else statData(model.kind, model.raw, model.bins);
      const existing = this.item(this.chartDraft.id);
      const color = existing?.color || (this.color === 'ink' ? 'blue' : this.color);
      statDraw(f.preview, model, { x: 0, y: 0, w: 520, h: 320 }, COLORS[color] || COLORS.blue, false, !!existing?.dashed);
      f.error.textContent = ''; f.apply.disabled = false; return true;
    } catch (err) {
      f.error.textContent = err.message; f.apply.disabled = true; return false;
    }
  }

  onClose() {
    this.graphClosed = true;
    if (!this.graphReady) {
      this.graphDocument?.removeEventListener('keydown', this.keyHandler, true);
      this.contentEl.textContent = '';
      return;
    }
    this.finishLasso(true);
    this.finishErase();
    this.commitInput();
    if (isPath(this.draft)) this.finishPath(false);
    this.graphDocument.removeEventListener('keydown', this.keyHandler, true);
    this.closeMenus();
    this.contentEl.textContent = '';
    if (!this.discard && serialize(this.data) !== this.original) this.onSave(this.data);
  }

  setTool(t) {
    this.finishLasso(true);
    this.finishErase();
    if (this.chartDraft) this.closeChart();
    if (isPath(this.draft)) this.finishPath(false);
    this.tool = t; this.draft = null; this.last = null;
    if (t !== 'select') this.selected = [];
    this.render();
  }

  toggleSelection(id) {
    this.last = null;
    if (id && this.item(id)) this.selected = this.selected.includes(id) ? this.selected.filter((x) => x !== id) : [...this.selected, id];
    this.render();
  }

  selectAll() {
    this.finishLasso(true);
    this.finishErase();
    if (this.chartDraft) this.closeChart();
    if (isPath(this.draft)) this.finishPath(false);
    this.tool = 'select'; this.draft = null; this.last = null;
    this.selected = this.data.items.map((it) => it.id);
    this.render();
  }

  checkpoint(snapshot = clone(this.data)) { this.undoStack.push(snapshot); if (this.undoStack.length > 100) this.undoStack.shift(); this.redoStack = []; }
  undo() { this.finishErase(); this.travel(this.undoStack, this.redoStack); }
  redo() { this.finishErase(); this.travel(this.redoStack, this.undoStack); }
  travel(from, to) {
    this.draft = null;
    if (!from.length) return this.render();
    to.push(clone(this.data)); this.data = from.pop(); this.selected = [];
    for (const k in this.fields) { const i = this.fields[k]; if (i.type === 'checkbox') i.checked = k === 'axes' ? this.data.view[k] !== false : !!this.data.view[k]; else i.value = this.data.view[k] ?? ''; }
    this.render();
  }

  setView(key, value) {
    if (key === 'axisFontSize') {
      const raw = this.fields.axisFontSize.value;
      const next = raw && Number.isFinite(value) ? Math.min(32, clampFontSize(value)) : undefined;
      this.fields.axisFontSize.value = next ?? '';
      if (next === this.data.view.axisFontSize) return;
      this.checkpoint();
      if (next === undefined) delete this.data.view.axisFontSize; else this.data.view.axisFontSize = next;
      this.render();
      return;
    }
    const previous = this.data.view;
    const v = Object.assign({}, previous, { [key]: value });
    if (key === 'xTickStep' || key === 'yTickStep') {
      const span = key === 'xTickStep' ? v.xmax - v.xmin : v.ymax - v.ymin;
      if (!this.fields[key].value.trim()) delete v[key];
      else if (!Number.isFinite(value) || value <= 0 || span / value > 100) {
        this.fields[key].value = previous[key] ?? '';
        return new Notice('Use a positive tick step with no more than 100 intervals.');
      }
      if (v[key] === previous[key]) return;
    }
    if (typeof value === 'number' && !Number.isFinite(value) && key !== 'xTickStep' && key !== 'yTickStep' ||
        !Number.isFinite(v.xmax - v.xmin) || !Number.isFinite(v.ymax - v.ymin) ||
        v.xmax <= v.xmin || v.ymax <= v.ymin || v.step <= 0) {
      this.fields[key].value = this.data.view[key];
      return new Notice('Each max must be above its min, and grid step above zero.');
    }
    this.checkpoint(); this.data.view = v; this.render();
  }

  item(id) { return this.data.items.find((i) => i.id === id); }
  chosen() { return this.selected.map((id) => this.item(id)).filter(Boolean); }
  copySelection(){
    const payload=selectionSnapshot(this.data,this.selected);if(!validSnapshot(payload))return false;
    selectionClipboard=payload;this.lastPasteKey=null;this.pasteCount=0;
    try{const api=this.graphDocument?.defaultView?.navigator?.clipboard;clipboardWrite=api?.writeText?Promise.resolve(api.writeText(JSON.stringify(payload))).then(()=>true,()=>false):Promise.resolve(false);}catch{clipboardWrite=Promise.resolve(false);}
    return true;
  }
  pasteSnapshot(payload,duplicate=false){
    if(!validSnapshot(payload)||this.graphClosed||this.input||this.chartDraft)return false;
    const key=JSON.stringify(payload);
    const count=duplicate?1:(this.lastPasteKey===key?(this.pasteCount||0)+1:1);
    const copies=freshCopies(payload,this.data,count);if(!copies.length)return false;
    this.finishLasso(true);this.finishErase();this.draft=null;this.drag=null;
    this.checkpoint();this.tool='select';this.data.items.push(...copies);this.selected=copies.map(it=>it.id);
    if(!duplicate){this.lastPasteKey=key;this.pasteCount=count;}
    this.render();this.focusStage();return true;
  }
  async pasteSelection(){
    const api=this.graphDocument?.defaultView?.navigator?.clipboard;
    let payload=selectionClipboard;
    if(api?.readText){
      try{await clipboardWrite;const fromSystem=parseSelection(await api.readText());if(fromSystem)payload=fromSystem;else if(await clipboardWrite)return false;}catch{/* use in-app clipboard if denied */}
    }
    return this.pasteSnapshot(payload);
  }
  duplicateSelection(){return this.pasteSnapshot(selectionSnapshot(this.data,this.selected),true);}
  restyle(key, val) { const list = this.chosen(); if (list.length) { this.checkpoint(); for (const it of list) it[key] = val; } }

  currentFontSize(it) {
    if (isVenn(it) && !Number.isFinite(it.fontSize) && it.a && it.b) {
      const circle = vennLayout(shapeBounds(scales(this.data.view), it.a, it.b), it.type)[0];
      return Math.round(Math.min(16, Math.max(10, (circle?.r ?? 40) / 2.7)));
    }
    return fontSizeOf(it.fontSize, DEFAULT_LABEL_SIZE);
  }

  changeFontSize(value, relative = false) {
    if (!Number.isFinite(value)) return;
    const changes = this.chosen().filter(supportsFontSize).map((it) => [it, this.currentFontSize(it)])
      .map(([it, size]) => [it, clampFontSize(relative ? size + value : value), size])
      .filter(([, next, old]) => next !== old);
    if (changes.length) {
      this.checkpoint();
      for (const [it, next] of changes) it.fontSize = next;
      this.render();
    } else this.refreshFontSize();
  }

  refreshFontSize() {
    if (!this.fontInput) return;
    const selected = this.chosen().filter(supportsFontSize);
    const sizes = new Set(selected.map((it) => this.currentFontSize(it)));
    this.fontInput.disabled = this.fontDown.disabled = this.fontUp.disabled = !selected.length;
    this.fontInput.placeholder = selected.length ? 'Mixed' : '—';
    this.fontInput.value = sizes.size === 1 ? [...sizes][0] : '';
  }

  /* Turn every selected label by a step, or set it back to zero when step is 0. */
  rotate(step) {
    const list = this.chosen().filter((i) => i.label);
    if (!list.length) return;
    this.checkpoint();
    for (const it of list) it.rot = step ? ((((it.rot || 0) + step + 180) % 360 + 360) % 360) - 180 : 0;
    this.render();
  }

  remove(...ids) { this.removeItems(ids); }
  removeItems(ids, record = true) {
    const gone = ids.map((id) => this.item(id)).filter(Boolean);
    if (!gone.length) return;
    if (record) this.checkpoint();
    for (const it of this.data.items) for (const p of endpoints(it)) {
      const t = p.ref && gone.find((g) => g.id === p.ref);
      if (t) { delete p.ref; p.x = t.x; p.y = t.y; }
    }
    this.data.items = this.data.items.filter((i) => !gone.includes(i));
    this.selected = []; this.render();
  }

  pixel(e) {
    const m = this.svg.getScreenCTM().inverse(), pt = this.svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const q = pt.matrixTransform(m);
    return [q.x, q.y];
  }

  /* Pointer position in graph units, snapped to points, then intersections, then half grid steps. */
  locate(e, ignore) {
    const [px, py] = this.pixel(e), v = this.data.view, s = scales(v);
    const near = (x, y) => Math.hypot(x - px, y - py) < 11;
    const round = (n) => +n.toFixed(4);
    const clampX = (x) => Math.min(v.xmax, Math.max(v.xmin, x)), clampY = (y) => Math.min(v.ymax, Math.max(v.ymin, y));
    if (this.snap) {
      const p = this.data.items.find((i) => i.type === 'point' && i.id !== ignore && near(s.X(i.x), s.Y(i.y)));
      if (p) return { x: p.x, y: p.y, ref: p.id };
      if (!ignore) {
        const c = intersections(this.data).find((q) => near(q[0], q[1]));
        if (c) return { x: round(s.ix(c[0])), y: round(s.iy(c[1])) };
      }
      const h = v.step / 2, gx = Math.round(s.ix(px) / h) * h, gy = Math.round(s.iy(py) / h) * h;
      if (near(s.X(gx), s.Y(gy))) return { x: round(clampX(gx)), y: round(clampY(gy)) };
    }
    return { x: round(clampX(s.ix(px))), y: round(clampY(s.iy(py))) };
  }

  endpoint(p) { return p.ref ? { ref: p.ref } : { x: p.x, y: p.y }; }

  add(it) {
    this.checkpoint();
    Object.assign(it, { id: uid(), color: this.color });
    if (this.dashed && !['point', 'text'].includes(it.type)) it.dashed = true;
    this.data.items.push(it);
    return it;
  }

  beginErase(e, capture) {
    if (this.erasing) return;
    this.erasing = { pointer: e.pointerId, x: e.clientX, y: e.clientY, before: null, selected: [...this.selected] };
    capture();
    this.sweepErase(e);
  }

  sweepErase(e) {
    const stroke = this.erasing;
    if (!stroke || stroke.pointer !== e.pointerId) return;
    const dx = e.clientX - stroke.x, dy = e.clientY - stroke.y;
    const steps = Math.max(1, Math.min(4096, Math.ceil(Math.hypot(dx, dy) / 3)));
    const ids = new Set();
    for (let i = 1; i <= steps; i++) {
      // Pointer capture retargets events to the SVG. Hit-test the actual position instead.
      const hit = this.graphDocument.elementFromPoint(stroke.x + dx * i / steps, stroke.y + dy * i / steps);
      const group = hit?.closest('.sg-item[data-id]');
      if (group && this.svg.contains(group)) ids.add(group.getAttribute('data-id'));
    }
    stroke.x = e.clientX; stroke.y = e.clientY;
    if (!ids.size) return;
    if (!stroke.before) stroke.before = clone(this.data);
    this.removeItems([...ids], false);
  }

  finishErase(cancel = false) {
    const stroke = this.erasing;
    if (!stroke) return;
    this.erasing = null;
    if (stroke.before) {
      if (cancel) { this.data = stroke.before; this.selected = stroke.selected; this.render(); }
      else this.checkpoint(stroke.before);
    }
  }

  beginLasso(e) {
    const start = this.pixel(e);
    this.lasso = { pointer: e.pointerId, points: [start], additive: e.shiftKey,
      startX: e.clientX, startY: e.clientY, dragged: false, outline: null, overlay: null };
    this.last = null;
    try { this.svg.setPointerCapture(e.pointerId); } catch { /* Optional in test hosts. */ }
  }

  extendLasso(e) {
    const l = this.lasso;
    if (!l.dragged && Math.hypot(e.clientX - l.startX, e.clientY - l.startY) < 4) return;
    l.dragged = true;
    const point = this.pixel(e), last = l.points[l.points.length - 1];
    if (Math.hypot(point[0] - last[0], point[1] - last[1]) < 2 && l.outline) return;
    if (l.points.length >= 1500) l.points = l.points.filter((_, i) => i % 2 === 0);
    l.points.push(point);
    l.outline = selectionOutline(l.points);
    if (!l.overlay) l.overlay = el(this.svg, 'polygon', { class: 'sg-lasso', 'aria-hidden': 'true', 'pointer-events': 'none' });
    l.overlay.setAttribute('points', l.outline.map(p => p.join(',')).join(' '));
  }

  finishLasso(cancel = false) {
    const l = this.lasso;
    if (!l) return;
    this.lasso = null;
    l.overlay?.remove();
    if (this.svg.hasPointerCapture?.(l.pointer)) this.svg.releasePointerCapture(l.pointer);
    if (cancel) return;
    const ids = new Set(l.additive ? this.selected : []);
    if (l.outline) {
      for (const g of this.svg.querySelectorAll('.sg-item[data-id]')) {
        const id = g.getAttribute('data-id');
        if (!this.item(id)) continue;
        const b = g.getBBox();
        if (outlineContains(l.outline, b.x + b.width / 2, b.y + b.height / 2)) ids.add(id);
      }
    }
    this.selected = this.data.items.filter(it => ids.has(it.id)).map(it => it.id);
    this.render();
  }

  beginGroupMove(e) {
    this.last = null;
    this.drag = { translateSelection: true, start: this.pixel(e), before: clone(this.data), ids: [...this.selected], pointer: e.pointerId };
    try { this.svg.setPointerCapture(e.pointerId); } catch {}
  }

  cancelGroupMove() {
    if (!this.drag?.translateSelection) return;
    this.data = this.drag.before;
    this.drag = null;
    this.render();
  }

  cancelResize() {
    if(!this.drag?.resizeSelection)return;
    this.data=this.drag.before;this.drag=null;this.render();
  }

  down(e) {
    if (e.button !== 0 || this.erasing || this.lasso || this.drag?.translateSelection || this.drag?.rotateSelection || this.drag?.resizeSelection) return;
    e.preventDefault();
    this.stage.focus({ preventScroll: true }); // so Delete and shortcuts act on the graph
    if (this.input) { this.commitInput(); this.last = null; return; }
    this.closeMenus();
    if(this.tool==='select'&&e.target.hasAttribute('data-group-resize')&&this.selected.length){
      const bounds=selectionBounds(this.data,this.selected);
      if(!bounds)return;
      const corners=resizeCorners(resizeFrame(bounds)),n=Number(e.target.getAttribute('data-group-resize'));
      if(!Number.isInteger(n)||n<0||n>3)return;
      this.last=null;
      this.drag={resizeSelection:true,start:this.pixel(e),corner:corners[n],pivot:corners[(n+2)%4],
        before:clone(this.data),ids:[...this.selected],pointer:e.pointerId};
      try{this.svg.setPointerCapture(e.pointerId);}catch{}
      return;
    }
    if(this.tool==='select'&&e.target.hasAttribute('data-group-rotate')&&this.selected.length){
      const pivot=[+e.target.getAttribute('data-px'),+e.target.getAttribute('data-py')],start=this.pixel(e);
      this.drag={rotateSelection:true,pivot,start,before:clone(this.data),ids:[...this.selected],pointer:e.pointerId};
      try{this.svg.setPointerCapture(e.pointerId);}catch{}
      return;
    }
    const group = e.target.closest('[data-id]'), id = group && group.getAttribute('data-id');
    const onHandle = e.target.hasAttribute('data-handle') || e.target.hasAttribute('data-rotate');
    // A selection is a movable group, not just independent hit targets. The
    // transparent bounding-box hit area handles gaps, and selected objects
    // also initiate translation. The rotation handle above is independent.
    if (this.tool === 'select' && this.selected.length > 1 && !e.shiftKey &&
        (this.selected.includes(id) || e.target.hasAttribute('data-group-move'))) {
      return this.beginGroupMove(e);
    }
    // Modified clicks must not be mistaken for rename/double-clicks on nearby objects.
    if (this.tool === 'select' && !id && !onHandle && !e.target.hasAttribute('data-axis')) return this.beginLasso(e);
    if (this.tool === 'select' && e.shiftKey && !onHandle) return this.toggleSelection(id);
    const last = this.last;
    this.last = { id, t: e.timeStamp, x: e.clientX, y: e.clientY };
    const sameTarget = this.tool !== 'select' || last?.id === id;
    if (['select', 'curve', 'fill'].includes(this.tool) && !e.shiftKey && !onHandle && sameTarget && last &&
        e.timeStamp - last.t < 400 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 6) {
      this.last = null;
      return this.double(e);
    }
    const p = this.locate(e);
    const capture = () => { try { this.svg.setPointerCapture(e.pointerId); } catch (x) { /* not supported */ } };

    if (this.tool === 'erase') return this.beginErase(e, capture);
    if (this.tool === 'select') {
      const handle = e.target.getAttribute('data-handle');
      const pivot = e.target.hasAttribute('data-rotate') ? [+e.target.getAttribute('data-px'), +e.target.getAttribute('data-py')] : null;
      if (!id) this.selected = [];
      else {
        if (!this.selected.includes(id)) this.selected = [id];
        const it = this.item(id);
        this.color = it.color || 'ink'; this.dashed = !!it.dashed;
        this.drag = { id, pivot, start: this.pixel(e), before: clone(this.data), orig: clone(it), handle: handle === null ? null : +handle, label: !!e.target.closest('[data-label]') && it.type !== 'text' };
        capture();
      }
    } else if (this.tool === 'point') {
      const it = this.add({ type: 'point', x: p.x, y: p.y, label: '' });
      this.render(); this.rename(it.id);
      return;
    } else if (this.tool === 'text') {
      const it = this.add({ type: 'text', x: p.x, y: p.y, label: '' });
      this.render(); this.rename(it.id);
      return;
    } else if (this.tool === 'pen') {
      this.draft = { type: 'pen', pts: [this.raw(e)] }; capture();
    } else if (isPath({ type: this.tool })) {
      if (!this.draft) this.draft = { type: this.tool, pts: [] };
      if (this.tool === 'fill' && this.draft.pts.length > 2) {
        const f = resolve(this.data, this.draft.pts[0]), sc = scales(this.data.view);
        if (Math.hypot(sc.X(f.x) - sc.X(p.x), sc.Y(f.y) - sc.Y(p.y)) < 8) return this.finishPath();
      }
      const last = this.draft.pts[this.draft.pts.length - 1];
      const s = scales(this.data.view);
      const q = last && resolve(this.data, last);
      if (!q || Math.hypot(s.X(q.x) - s.X(p.x), s.Y(q.y) - s.Y(p.y)) > 6) {
        this.draft.pts.push(this.endpoint(p));
        if (isCurvedArrow({type:this.tool}) && this.draft.pts.length === 3) return this.finishPath(false);
      }
    } else if (isShape({ type: this.tool })) {
      if (this.draft) {
        this.draft.b = shapeCorner(this.data.view, this.tool, this.draft.a, p);
        return this.finishShape();
      }
      this.draft = { type: this.tool, a: shapePoint(p), b: shapePoint(p), start: this.pixel(e), pointer: e.pointerId };
      capture();
    } else if (!this.draft) {
      this.draft = { type: this.tool, a: this.endpoint(p), b: this.endpoint(p), start: this.pixel(e) }; capture();
    } else {
      this.draft.b = this.endpoint(p); this.finishLine(); return;
    }
    this.render();
  }

  raw(e) { const [px, py] = this.pixel(e), s = scales(this.data.view); return [+s.ix(px).toFixed(3), +s.iy(py).toFixed(3)]; }

  move(e) {
    if (this.lasso) {
      if (this.lasso.pointer !== e.pointerId) return;
      if (e.pointerType === 'mouse' && !(e.buttons & 1)) return this.finishLasso(true);
      return this.extendLasso(e);
    }
    if (this.erasing) {
      if (this.erasing.pointer !== e.pointerId) return;
      if (e.pointerType === 'mouse' && !(e.buttons & 1)) return this.finishErase();
      return this.sweepErase(e);
    }
    const d = this.draft;
    if (this.drag?.translateSelection) {
      const g = this.drag;
      if (e.pointerId !== g.pointer) return;
      if (e.pointerType === 'mouse' && !(e.buttons & 1)) return this.cancelGroupMove();
      const [px,py] = this.pixel(e), sc = scales(g.before.view);
      const dpx = px-g.start[0], dpy = py-g.start[1];
      if (!g.moved && Math.hypot(dpx,dpy)<3) return;
      const dx=sc.ix(px)-sc.ix(g.start[0]), dy=sc.iy(py)-sc.iy(g.start[1]), half=g.before.view.step/2;
      const ux=this.snap?Math.round(dx/half)*half:dx, uy=this.snap?Math.round(dy/half)*half:dy;
      if (!ux && !uy && !g.moved) return;
      g.moved=!!(ux||uy);
      this.data=translateSelectionData(g.before,g.ids,ux,uy);
      this.render(); return;
    }
    if (this.drag?.resizeSelection){
      const g=this.drag;if(e.pointerId!==g.pointer)return;
      if(e.pointerType==='mouse'&&!(e.buttons&1))return this.cancelResize();
      const q=this.pixel(e),delta=[q[0]-g.start[0],q[1]-g.start[1]];
      if(!g.moved&&Math.hypot(...delta)<3)return;
      const factor=resizeFactor(g.corner,g.pivot,delta,g.before,g.ids);
      g.moved=Math.abs(factor-1)>1e-10;g.factor=factor;
      this.data=resizeSelectionData(g.before,g.ids,g.pivot,factor);this.render();return;
    }
    if (this.drag?.rotateSelection){
      const g=this.drag;if(e.pointerId!==g.pointer)return;
      const q=this.pixel(e),c=g.pivot;
      const deg=(Math.atan2(q[1]-c[1],q[0]-c[0])-Math.atan2(g.start[1]-c[1],g.start[0]-c[0]))*180/Math.PI;
      const angle=e.shiftKey?Math.round(deg/15)*15:deg;
      if(Math.abs(angle)<.15&&!g.moved)return;
      g.moved=true;g.angle=angle;this.data=keepRotatedSelectionVisible(rotateSelectionData(g.before,g.ids,c,angle),g.ids);
      this.render();return;
    }
    if (this.drag) {
      const g = this.drag, it = this.item(g.id), [px, py] = this.pixel(e), s = scales(this.data.view);
      const dpx = px - g.start[0], dpy = py - g.start[1];
      if (!g.moved && Math.hypot(dpx, dpy) < 3) return;
      g.moved = true;
      const dx = s.ix(px) - s.ix(g.start[0]), dy = s.iy(py) - s.iy(g.start[1]);
      const shift = (q, o) => { q.x = +(o.x + dx).toFixed(4); q.y = +(o.y + dy).toFixed(4); };
      if (g.pivot) {
        let [lx,ly]=[px,py];if(isShape(it)&&it.angle){const b=shapeBounds(s,it.a,it.b);[lx,ly]=rotatePixel([px,py],[b.x+b.w/2,b.y+b.h/2],-it.angle);}
        let a = (Math.atan2(lx - g.pivot[0], g.pivot[1] - ly) * 180) / Math.PI;
        a = e.shiftKey ? Math.round(a / 15) * 15 : Math.round(a);
        it.rot = a;
      }
      else if (g.label) { const [ux,uy]=isShape(it)&&it.angle?rotatePixel([dpx,dpy],[0,0],-it.angle):[dpx,dpy];it.dx = Math.round((g.orig.dx || 0) + ux); it.dy = Math.round((g.orig.dy || 0) + uy); }
      else if (g.handle !== null) {
        const p = this.locate(e, it.id);
        if (isShape(it)) {
          const original=g.orig,box=shapeBounds(s,original.a,original.b),center=[box.x+box.w/2,box.y+box.h/2];
          const angle=original.angle||0, local=rotatePixel([s.X(p.x),s.Y(p.y)],center,-angle);
          const origin=original[g.handle?'a':'b'];
          const corner=shapeCorner(this.data.view,it.type,origin,{x:s.ix(local[0]),y:s.iy(local[1])});
          const bounds=shapeBounds(s,origin,corner);
          if(bounds.w>=4&&bounds.h>=4){
            const mid=[bounds.x+bounds.w/2,bounds.y+bounds.h/2],newMid=rotatePixel(mid,center,angle);
            const dx=s.ix(newMid[0])-s.ix(mid[0]),dy=s.iy(newMid[1])-s.iy(mid[1]);
            it[g.handle?'a':'b']={x:origin.x+dx,y:origin.y+dy};it[g.handle?'b':'a']={x:corner.x+dx,y:corner.y+dy};
          }
        } else if (isPath(it)) it.pts[g.handle] = this.endpoint(p);
        else it[g.handle ? 'b' : 'a'] = this.endpoint(p);
      } else if (it.type === 'point' || it.type === 'text') { const p = this.locate(e, it.id); it.x = p.x; it.y = p.y; }
      else if (it.type === 'pen') it.pts = g.orig.pts.map((q) => [+(q[0] + dx).toFixed(3), +(q[1] + dy).toFixed(3)]);
      else {
        const now = endpoints(it), was = endpoints(g.orig);
        now.forEach((q, n) => { if (!q.ref) shift(q, was[n]); });
      }
      return this.render();
    }
    if (!d) return;
    if (d.type === 'pen') d.pts.push(this.raw(e));
    else if (isPath(d)) d.hover = this.endpoint(this.locate(e));
    else if (isShape(d)) {
      if (d.pointer !== null && d.pointer !== e.pointerId) return;
      d.b = shapeCorner(this.data.view, d.type, d.a, this.locate(e));
    } else d.b = this.endpoint(this.locate(e));
    this.render();
  }

  up(e) {
    if (this.lasso) {
      if (this.lasso.pointer !== e.pointerId) return;
      this.extendLasso(e);
      return this.finishLasso();
    }
    if (this.erasing) {
      if (this.erasing.pointer !== e.pointerId) return;
      this.sweepErase(e); return this.finishErase();
    }
    if((this.drag?.rotateSelection||this.drag?.translateSelection||this.drag?.resizeSelection)&&e.pointerId!==this.drag.pointer)return;
    if (this.drag) {
      const g = this.drag; this.drag = null;
      if (g.moved) this.checkpoint(g.before);
      return this.render();
    }
    const d = this.draft;
    if (!d) return;
    if (d.type === 'pen') {
      this.draft = null;
      if (d.pts.length > 1) this.add({ type: 'pen', pts: d.pts, label: '' });
      this.render();
    } else if (isShape(d)) {
      if (d.pointer !== e.pointerId) return;
      d.pointer = null;
      const [px, py] = this.pixel(e);
      if (Math.hypot(px - d.start[0], py - d.start[1]) > 8) {
        d.b = shapeCorner(this.data.view, d.type, d.a, this.locate(e));
        this.finishShape();
      }
    } else if (d.start) {
      const [px, py] = this.pixel(e);
      if (Math.hypot(px - d.start[0], py - d.start[1]) > 8) { d.b = this.endpoint(this.locate(e)); this.finishLine(); }
    }
  }

  finishShape() {
    const d = this.draft;
    this.draft = null;
    const bounds = shapeBounds(scales(this.data.view), d.a, d.b);
    if (bounds.w >= 4 && bounds.h >= 4) this.add({ type: d.type, a: d.a, b: d.b, label: '' });
    this.render();
  }

  finishLine() {
    const d = this.draft; this.draft = null;
    const a = resolve(this.data, d.a), b = resolve(this.data, d.b);
    if (a.x === b.x && a.y === b.y) return this.render();
    const it = this.add({ type: d.type, a: d.a, b: d.b, label: '' });
    this.render(); this.rename(it.id);
  }

  finishPath(ask = true) {
    const d = this.draft; this.draft = null;
    if (!d || d.pts.length < (d.type === 'curve' ? 2 : 3)) return this.render();
    const it = this.add({ type: d.type, pts: d.pts, label: '' });
    this.render(); if (ask) this.rename(it.id);
  }

  double(e) {
    if (this.tool === 'curve' || this.tool === 'fill') return this.finishPath();
    if (this.tool !== 'select') return;
    const hit = this.graphDocument.elementFromPoint(e.clientX, e.clientY);
    const axis = hit && hit.getAttribute('data-axis');
    const group = hit && hit.closest('[data-id]');
    if (group) {
      const id = group.getAttribute('data-id'), setIndex = hit.getAttribute('data-venn-name');
      if (setIndex !== null && isVenn(this.item(id))) this.renameVennSet(id, Number(setIndex), hit);
      else this.rename(id);
    }
    else if (axis) this.prompt(hit.getAttribute('x'), hit.getAttribute('y'), this.data.view[axis], (t) => { this.fields[axis].value = t; this.setView(axis, t); });
  }

  renameVennSet(id, index, node) {
    const it = this.item(id);
    if (!isVenn(it)) return;
    const name = 'ABC'[index], current = it.setNames?.[index] || name;
    this.prompt(+node.getAttribute('x'), +node.getAttribute('y'), current, (value) => {
      const next = value.replace(/\s+/g, ' ').slice(0, 40) || name;
      if (next === current) return;
      this.checkpoint();
      it.setNames ??= [];
      it.setNames[index] = next;
      this.render();
    });
  }

  rename(id) {
    const it = this.item(id);
    if (!it) return;
    if (isChart(it)) return this.openChart(it.chart?.kind, it.id);
    const node = this.svg.querySelector(`[data-id="${id}"]`);
    let x, y;
    const label = node && node.querySelector('[data-label]');
    if (label) { x = +label.getAttribute('x'); y = +label.getAttribute('y'); if(isShape(it)&&it.angle){const b=shapeBounds(scales(this.data.view),it.a,it.b);[x,y]=rotatePixel([x,y],[b.x+b.w/2,b.y+b.h/2],it.angle);} }
    else if (it.type === 'point' || it.type === 'text') { const s = scales(this.data.view); x = s.X(it.x) + 9; y = s.Y(it.y) - 9; }
    else if (isShape(it)) { const b = shapeBounds(scales(this.data.view), it.a, it.b); x = b.x + b.w / 2; y = b.y + b.h / 2; }
    else { const P = polyline(this.data, it); [x, y] = P[P.length - 1]; }
    this.prompt(x, y, it.label || '', (text) => {
      const cur = this.item(id);
      if (!cur) return;
      if (cur.type === 'text' && !text) this.data.items = this.data.items.filter((i) => i.id !== id);
      else if (text !== (cur.label || '')) { if (cur.label) this.checkpoint(); cur.label = text; }
      this.render();
    }, () => { if (it.type === 'text' && !it.label) { this.data.items = this.data.items.filter((i) => i.id !== id); this.render(); } });
  }

  prompt(x, y, value, done, cancel) {
    this.commitInput();
    const i = this.graphDocument.createElement('textarea');
    i.className = 'sg-name'; i.value = value; i.placeholder = 'Enter: done. Shift+Enter: new line';
    const grow = () => { i.rows = i.value.split('\n').length; };
    grow(); i.addEventListener('input', grow);
    let shift = false;
    const finish = (e) => { e.preventDefault(); e.stopPropagation(); if (this.input && this.input.i === i) this.commitInput(); };
    i.addEventListener('keydown', (e) => { shift = e.shiftKey; if (e.key === 'Enter' && !e.shiftKey) finish(e); });
    // some keyboards report Enter only as a line break, so catch that too
    i.addEventListener('beforeinput', (e) => { if (!shift && (e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph')) finish(e); });
    i.addEventListener('keyup', () => { shift = false; });
    i.style.left = Math.min(78, Math.max(0, (x / W) * 100)) + '%';
    i.style.top = Math.min(92, Math.max(0, ((y - 18) / H) * 100)) + '%';
    this.stage.appendChild(i);
    this.input = { i, done, cancel };
    i.focus(); i.select();
    i.addEventListener('blur', () => { if (this.input && this.input.i === i && this.graphDocument.activeElement !== i) this.commitInput(); });
    // focus again once the pointer event that opened the box has finished
    setTimeout(() => { if (this.input && this.input.i === i) i.focus(); }, 0);
  }

  focusStage() { if (this.stage) this.stage.focus({ preventScroll: true }); }

  typing(target) { return !!target && (target.isContentEditable || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA' || (target.tagName === 'INPUT' && target.type !== 'checkbox')); }

  commitInput(save = true) {
    const p = this.input;
    if (!p) return;
    this.input = null;
    const text = p.i.value.trim();
    p.i.remove();
    if (save) p.done(text); else if (p.cancel) p.cancel();
    this.focusStage(); // the cursor leaves the box and shortcuts work again
  }

  /* Esc: end the shape being drawn (staying in the tool), then clear selection, then Select mode, then close. */
  escape() {
    if(this.drag?.translateSelection)return this.cancelGroupMove();
    if(this.drag?.resizeSelection)return this.cancelResize();
    if(this.drag?.rotateSelection){this.data=this.drag.before;this.drag=null;return this.render();}
    if (this.lasso) return this.finishLasso(true);
    if (this.erasing) return this.finishErase(true);
    if (this.chartDraft) return this.closeChart();
    if (this.input) return this.commitInput(false);
    if (isPath(this.draft)) return this.finishPath(false);
    if (this.draft || this.selected.length) { this.draft = null; this.drag = null; this.selected = []; return this.render(); }
    if (this.tool !== 'select') return this.setTool('select');
    this.close();
  }

  key(e) {
    if(e.defaultPrevented || this.graphClosed || (this.contentEl?.contains && e.target && !this.contentEl.contains(e.target) && e.target!==this.graphDocument?.body))return;
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (this.chartDraft && this.chartForm.panel.contains(e.target)) {
      if (e.key === 'Escape') { stop(); this.closeChart(); }
      return;
    }
    if (this.input) {
      if (e.key === 'Enter' && !e.shiftKey) { stop(); this.commitInput(); }
      else if (e.key === 'Escape') { stop(); this.commitInput(false); }
      return;
    }
    if (this.typing(e.target)) return;
    if(e.key==='Escape'&&(this.menuControllers||[]).some(m=>!m.panel.hidden)){stop();this.closeMenus();this.focusStage();return;}
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if(mod&&k==='c'&&this.selected.length){stop();return this.copySelection();}
    if(mod&&k==='v'){stop();return this.pasteSelection();}
    if(mod&&k==='d'&&this.selected.length){stop();return this.duplicateSelection();}
    if (mod && k === 'z') { stop(); return e.shiftKey ? this.redo() : this.undo(); }
    if (mod && k === 'y') { stop(); return this.redo(); }
    if (mod && k === 'a') { stop(); return this.selectAll(); }
    if (mod || e.altKey) return;
    if (e.key === 'Escape') {
      stop();
      return this.escape();
    }
    if (e.key === 'Enter' || e.key === 'F2') {
      stop();
      if (isPath(this.draft)) return this.finishPath();
      if (this.selected.length === 1) this.rename(this.selected[0]);
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') { stop(); return this.remove(...this.selected); }
    const turn = { BracketLeft: -1, BracketRight: 1 }[e.code];
    if ((turn || e.key === '0') && this.selected.length) {
      stop();
      return this.rotate(turn ? turn * (e.shiftKey ? 1 : 15) : 0);
    }
    if (k === 'g') { stop(); this.snap = !this.snap; return this.render(); }
    const t = [...TOOLS, ...SHAPES].find((x) => x[2] === k);
    if (t) { stop(); this.setTool(t[0]); }
  }

  render() {
    let data = this.data;
    const d = this.draft;
    if (d) {
      const ghost = Object.assign({}, d, { id: 'draft', color: this.color, dashed: this.dashed });
      if (isPath(d) && d.hover) ghost.pts = [...d.pts, d.hover];
      data = Object.assign({}, this.data, { items: [...this.data.items, ghost] });
    }
    draw(this.svg, data, this.selected);
    if(this.tool==='select'&&this.selected.length){
      const bounds=selectionBounds(data,this.selected);
      if(bounds){
        const {c}=bounds, frame=resizeFrame(bounds),{l,r,t,b}=frame;
        const x=Math.max(15,Math.min(W-15,c[0])),y=Math.max(15,t-27);
        const attrs={x:l,y:t,width:r-l,height:b-t};
        if (this.selected.length > 1) {
          const hit=el(this.svg,'rect',{...attrs,class:'sg-group-move','data-group-move':'1',fill:'transparent','pointer-events':'all','aria-label':'Drag selection to move'});
          // Place the movable area behind items, so Shift-click still reaches the
          // actual item and individual hit regions remain available.
          const firstItem=this.svg.querySelector?.('.sg-item');
          if (firstItem && this.svg.insertBefore) this.svg.insertBefore(hit,firstItem);
        }
        el(this.svg,'rect',{...attrs,class:'sg-group-outline','pointer-events':'none'});
        el(this.svg,'line',{x1:x,y1:y+10,x2:c[0],y2:t-5,class:'sg-stem','pointer-events':'none'});
        const handle=el(this.svg,'circle',{cx:x,cy:y,r:13,class:'sg-group-rotate','data-group-rotate':'1','data-px':c[0],'data-py':c[1],role:'button','aria-label':'Rotate selected elements; hold Shift to snap'});
        el(handle,'title',{},'Rotate selection • Hold Shift for 15° steps');
        el(this.svg,'path',{d:`M ${x+6} ${y+3} A 7 7 0 1 1 ${x+5} ${y-5} M ${x+1} ${y-5} L ${x+6} ${y-5} L ${x+6} ${y-10}`,class:'sg-group-rotate-icon','pointer-events':'none'});
        for(const [n,[cx,cy]] of resizeCorners(frame).entries()){
          const h=el(this.svg,'rect',{x:cx-5.5,y:cy-5.5,width:11,height:11,rx:1.5,
            class:'sg-group-resize '+(n%2?'sg-resize-nesw':'sg-resize-nwse'),
            'data-group-resize':n,role:'button','aria-label':'Resize selection proportionally from corner '+(n+1)});
          el(h,'title',{},'Resize proportionally • Opposite corner stays fixed');
        }
        if(this.drag?.rotateSelection&&Number.isFinite(this.drag.angle))el(this.svg,'text',{x:Math.min(W-45,x+18),y:y+4,class:'sg-label','pointer-events':'none'},Math.round(this.drag.angle)+'°');
      }
    }
    for (const id in this.toolButtons) this.toolButtons[id].classList.toggle('sg-on', id === this.tool);
    this.arrowMenu?.trigger.classList.toggle('sg-on',ARROW_TYPES.includes(this.tool));
    this.shapeMenu.value = isShape({ type: this.tool }) ? this.tool : '';
    this.shapeMenu.classList.toggle('sg-on', !!this.shapeMenu.value);
    for (const c in this.swatches) this.swatches[c].classList.toggle('sg-on', c === this.color);
    this.dashButton.classList.toggle('sg-on', this.dashed);
    this.snapButton.classList.toggle('sg-on', this.snap);
    const chartSelected = this.selected.length === 1 && isChart(this.item(this.selected[0]));
    this.editChartButton.hidden = !chartSelected;
    this.refreshFontSize();
    this.selectAllButton.disabled = !this.data.items.length;
    if(this.duplicateButton)this.duplicateButton.disabled=!this.selected.length;
    this.status.textContent = this.selected.length > 1
      ? `${this.selected.length} objects selected. Drag inside to move; square corners resize proportionally; round handle rotates.`
      : this.selected.length ? 'Drag the object to move; square corners resize proportionally; round handle rotates.' : HINTS[this.tool];
  }
}

/* ---------- plugin ---------- */
class SketchGraphPlugin extends Plugin {
  async onload() {
    this.registerMarkdownCodeBlockProcessor(LANG, (source, host, ctx) => this.renderBlock(source, host, ctx));

    this.addCommand({
      id: 'insert-graph', name: 'Insert graph into note',
      editorCallback: (editor) => {
        const data = blank(), at = editor.getCursor();
        const lead = at.ch === 0 ? '' : '\n';
        editor.replaceSelection(lead + block(data) + '\n');
      },
    });

  }

  /* Write the new version back to wherever the block is stored. The clipboard is the last resort. */
  async save(data, path, line) {
    try {
      if (await this.store(data, path, line)) return;
      // Obsidian writes edits to disk after a short delay, so look once more
      await new Promise((done) => setTimeout(done, 2500));
      if (await this.store(data, path, line)) return;
    } catch (e) {
      console.error('Sketch Graph: save failed', e);
    }
    this.rescue(data);
  }

  async store(data, path, line) {
    const own = path ? this.app.vault.getAbstractFileByPath(path) : null;
    if (own instanceof TFile && own.extension === 'md' && (await this.writeNote(own, data, line))) return true;
    if (this.writeOpenCard(data)) return true;
    if (own instanceof TFile && own.extension === 'canvas' && (await this.writeCanvas(own, data))) return true;
    // The reported path did not hold the block: search the vault for this graph's id
    for (const file of this.app.vault.getFiles()) {
      if (file.extension !== 'md' && file.extension !== 'canvas') continue;
      if (!(await this.app.vault.cachedRead(file)).includes(data.id)) continue;
      if (file.extension === 'md' ? await this.writeNote(file, data) : await this.writeCanvas(file, data)) return true;
    }
    return false;
  }

  /* Only touch a block that carries this id, except in the note the graph was opened from. */
  async writeNote(file, data, line) {
    let ok = false;
    await this.app.vault.process(file, (text) => {
      if (line === undefined && !text.includes(`"${data.id}"`)) return text;
      const next = replaceBlock(text, data, line);
      ok = next !== null;
      return ok ? next : text;
    });
    return ok;
  }

  /* A graph typed into a text card on an open canvas. */
  writeOpenCard(data, change = replaceBlock) {
    for (const leaf of this.app.workspace.getLeavesOfType('canvas')) {
      const canvas = leaf.view && leaf.view.canvas;
      if (!canvas || !canvas.nodes) continue;
      for (const node of canvas.nodes.values()) {
        if (typeof node.text !== 'string' || !node.text.includes(`"${data.id}"`)) continue;
        const next = change(node.text, data);
        if (next === null) continue;
        node.setText(next);
        canvas.requestSave();
        return true;
      }
    }
    return false;
  }

  async writeCanvas(file, data) {
    let ok = false;
    await this.app.vault.process(file, (raw) => {
      let json;
      try { json = JSON.parse(raw); } catch (e) { return raw; }
      for (const node of json.nodes || []) {
        if (typeof node.text !== 'string' || !node.text.includes(`"${data.id}"`)) continue;
        const next = replaceBlock(node.text, data);
        if (next !== null) { node.text = next; ok = true; break; }
      }
      return ok ? JSON.stringify(json, null, '\t') : raw;
    });
    return ok;
  }

  async duplicate(data, path, line) {
    const file = path ? this.app.vault.getAbstractFileByPath(path) : null;
    let ok = false;
    try {
      if (file instanceof TFile && file.extension === 'md') {
        await this.app.vault.process(file, (text) => {
          const next = duplicateBlock(text, data, line);
          ok = next !== null;
          return ok ? next : text;
        });
      }
    } catch (e) {
      console.error('Sketch Graph: duplicate failed', e);
    }
    if (!ok) { await copyGraph(data); new Notice('Could not duplicate in place, so paste the copy where you want it.', 8000); }
  }

  async deleteGraph(data, path, line) {
    const file = path ? this.app.vault.getAbstractFileByPath(path) : null;
    let ok = false;
    try {
      if (file instanceof TFile && file.extension === 'md') {
        await this.app.vault.process(file, (text) => {
          const next = removeBlock(text, data, line);
          ok = next !== null;
          return ok ? next : text;
        });
      }
      if (!ok) ok = this.writeOpenCard(data, removeBlock);
    } catch (e) {
      console.error('Sketch Graph: delete failed', e);
    }
    if (!ok) new Notice('Sketch Graph could not find this block. Delete it in editing view instead.', 8000);
  }

  rescue(data) {
    navigator.clipboard.writeText(block(data));
    new Notice('Sketch Graph could not find the original block. The updated graph is on your clipboard, paste it over the old one.', 10000);
  }

  renderBlock(source, host, ctx) {
    host.classList.add('sg-block');
    let data;
    try { data = parse(source); }
    catch (e) { host.textContent = 'Sketch Graph: this block has invalid data (' + e.message + ')'; return; }
    const doc = host.ownerDocument;
    const actions = doc.createElement('div');
    actions.className = 'sg-actions';
    host.appendChild(actions);
    const make = (cls, text) => { const b = doc.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = text; actions.appendChild(b); return b; };
    const copy = make('sg-copybtn', 'Copy'), dup = make('sg-dupbtn', 'Duplicate'), del = make('sg-delbtn', 'Delete'), edit = make('sg-editbtn', 'Edit graph');
    let armed = null;
    const disarm = () => { clearTimeout(armed); armed = null; del.textContent = 'Delete'; del.classList.remove('sg-armed'); };
    del.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      // a second click confirms, so a stray click never removes a graph
      if (!armed) { del.textContent = 'Confirm delete'; del.classList.add('sg-armed'); armed = setTimeout(disarm, 3000); return; }
      disarm();
      const info = ctx.getSectionInfo(host);
      this.deleteGraph(data, ctx.sourcePath, info ? info.lineStart : undefined);
    });
    const frame = doc.createElement('div');
    frame.className = 'sg-frame';
    host.appendChild(frame);
    const svg = el(frame, 'svg', { class: 'sg-svg' });
    draw(svg, data);
    const grip = doc.createElement('div');
    grip.className = 'sg-resize'; grip.title = 'Drag to resize. Double-click for full width.';
    frame.appendChild(grip);
    const fit = (w) => { frame.style.width = w ? w + 'px' : ''; };
    fit(data.view.width);
    const keep = (width) => {
      if (width === data.view.width) return;
      const view = Object.assign({}, data.view, { width });
      if (!width) delete view.width;
      data = Object.assign({}, data, { view });
      fit(width);
      const info = ctx.getSectionInfo(host);
      this.save(data, ctx.sourcePath, info ? info.lineStart : undefined);
    };
    let sizing = null;
    grip.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      // offsetWidth ignores zoom (as on Canvas), so compare it with the on-screen width
      const w = frame.offsetWidth, zoom = frame.getBoundingClientRect().width / w || 1;
      sizing = { x: e.clientX, w, zoom, max: host.clientWidth || w, now: null };
      try { grip.setPointerCapture(e.pointerId); } catch (x) { /* not supported */ }
    });
    grip.addEventListener('pointermove', (e) => {
      if (!sizing) return;
      const w = sizing.w + (e.clientX - sizing.x) / sizing.zoom;
      sizing.now = Math.round(Math.max(Math.min(220, sizing.max), Math.min(sizing.max, w)));
      fit(sizing.now);
    });
    grip.addEventListener('pointerup', () => { const g = sizing; sizing = null; if (g && g.now !== null) keep(g.now); });
    grip.addEventListener('pointercancel', () => { sizing = null; fit(data.view.width); });
    grip.addEventListener('dblclick', (e) => { e.preventDefault(); keep(undefined); });
    for (const type of ['mousedown', 'touchstart', 'click', 'dblclick']) grip.addEventListener(type, (e) => e.stopPropagation());
    const open = (e) => {
      e.preventDefault(); e.stopPropagation();
      const info = ctx.getSectionInfo(host);
      const path = ctx.sourcePath, line = info ? info.lineStart : undefined;
      new GraphEditor(this.app, data, (d) => { data = d; draw(svg, d); this.save(d, path, line); }).open();
    };
    // keep Live Preview and embeds from treating these as drag or "edit source" clicks
    for (const type of ['pointerdown', 'mousedown', 'touchstart', 'dblclick']) actions.addEventListener(type, (e) => e.stopPropagation());
    edit.addEventListener('click', open);
    copy.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); copyGraph(data); });
    dup.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      const info = ctx.getSectionInfo(host);
      this.duplicate(data, ctx.sourcePath, info ? info.lineStart : undefined);
    });
    svg.addEventListener('dblclick', open);
  }
}

module.exports = SketchGraphPlugin;
module.exports.internals = { GraphEditor, removeBlock, duplicateBlock, replaceBlock, parse, serialize, block, blank, statData, histogramBins, statBox, arrowheadPoints, polyline, distributionDensity, distributionSpec, fontSizeOf, supportsFontSize, selectionOutline, outlineContains, REGRESSION_TEMPLATES, regressionTemplate, ordinaryLeastSquares, DERIVATIVE_GROUPS, DERIVATIVE_TEMPLATES, derivativeTemplate, derivativeOption, callPayoff, putPayoff, selectionSnapshot, freshCopies, parseSelection, rotateSelectionData, translateSelectionData, selectionBounds, resizeSelectionData, resizeFrame, resizeCorners, resizeFactor, itemScale };
