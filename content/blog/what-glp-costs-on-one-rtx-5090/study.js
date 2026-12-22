'use strict';

(async function enhanceStudy() {
  const root = document.querySelector('#glp-study')
  if (!root) return

  const resultsUrl = new URL('./results.json', document.currentScript.src)
  const response = await fetch(resultsUrl, { mode: 'same-origin' })
  if (!response.ok) return
  const D = await response.json()

  const P = D.primary, R = D.repeat
  const defaults = { t:'0', cache:'cold', contextPoint:'1000000', recallSize:'1000000', mix:'pooled', streams:'1', sort:'size', draft:'all', drafterMetric:'acceptance_pct', draftPoint:'15', queueMode:'natural', queuePoint:'32' }
  const names = {
    arith:'Arithmetic chains', bfcl_v3_static_local:'BFCL v3 · static', 'cruxeval-o':'CRUXEval-O',
    follow:'Instruction following', 'gsm8k-platinum':'GSM8K Platinum', ifeval_strict:'IFEval · strict',
    'math-500':'MATH-500', mmlu:'MMLU', 'mmlu-pro':'MMLU-Pro', multilingual:'Multilingual addition',
    qa:'Short QA', reason:'Reasoning', structured_json:'Structured JSON', tokenizer:'Tokenizer',
    track:'State tracking', divergence:'Reply divergence', 'divergence-extra':'Prose divergence',
    'xstest-benign':'XSTest · benign', prose:'Prose', code:'Code', reasoning:'Reasoning'
  }
  const taskName = key => names[key] || key
  const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
  const formats = new Map()
  function f(n,d=0){
    if (!Number.isFinite(n)) return '–'
    if (!formats.has(d)) formats.set(d,new Intl.NumberFormat('en-US',{maximumFractionDigits:d,minimumFractionDigits:d}))
    return formats.get(d).format(n).replace(/^-0(?=\.0+$|$)/, '0').replace('-', '−')
  }
  function sg(n,d=2) {
    const formatted = f(n,d)
    return (n > 0 && /[1-9]/.test(formatted) ? '+' : '') + formatted
  }
  function comparisonClass(change, better = 'neutral') {
    if (!Number.isFinite(change) || change === 0 || better === 'neutral') return ''
    const improved = better === 'higher' ? change > 0 : change < 0
    return ` class="delta-${improved ? 'better' : 'worse'}"`
  }
  function coloredDelta(value, better, digits = 2, suffix = '') {
    if (!Number.isFinite(value)) return '–'
    const change = sg(value, digits)
    const style = /[1-9]/.test(change) ? comparisonClass(value, better) : ''
    return `<strong${style}>${change}${suffix}</strong>`
  }
  function comparedOn(off, on, better, digits = 0, display = f(on, digits)) {
    const changed = Number.isFinite(off) && Number.isFinite(on) && f(off, digits) !== f(on, digits)
    const style = changed ? comparisonClass(on - off, better) : ''
    return style ? `<span${style}>${display}</span>` : display
  }
  const pct = (n,d=2) => Number.isFinite(n)?f(n,d)+'%':'–'
  const ci = (interval,d=2) => interval ? interval.map(n=>sg(n,d)).join(' to ') : '–'
  const note = html => '<p class="note">'+html+'</p>'
  const intro = html => '<p class="intro">'+html+'</p>'
  const legend = () => '<span class="legend"><span><i></i>GLP off</span><span><i></i>GLP on · α 0.9</span></span>'
  const tools = (left,right='') => '<div class="tools">'+left+(right?'<div>'+right+'</div>':'')+'</div>'
  const heading = (label,aside='') => '<div class="heading"><h3>'+label+'</h3>'+(aside?'<div>'+aside+'</div>':'')+'</div>'
  const link = (section,title) => '<a href="#'+section+'">'+title+'</a>'
  const temp = state => seg(state,'t',[['0','T = 0'],['1','T = 1']],'Temperature')
  const cells = (data,tag) => data.map(value=>'<'+tag+'>'+value+'</'+tag+'>').join('')
  function seg(state,key,choices,label){
    return '<div class="segment" role="group" aria-label="'+esc(label)+'">'+choices.map(([value,name])=>
      '<button class="choice" type="button" aria-pressed="'+(state[key]===value)+'" data-option="'+key+'" data-value="'+esc(value)+'">'+name+'</button>'
    ).join('')+'</div>'
  }
  function table(headers,rows,extra=''){
    return '<div class="scroll'+(extra?' '+extra:'')+'"><table><thead><tr>'+cells(headers,'th')+'</tr></thead><tbody>'
      +rows.map(row=>'<tr>'+cells(row,'td')+'</tr>').join('')+'</tbody></table></div>'
  }
  const twins = (a,b,scale) => '<div class="twins" aria-hidden="true"><i style="width:'+100*a/scale+'%"></i><i style="width:'+100*b/scale+'%"></i></div>'
  function axis(left,center,right){
    return '<div class="scale" aria-hidden="true">'+cells([left,center,right],'span')+'</div>'
  }
  function niceMax(n){
    if(!n) return 1
    const factor=10**Math.floor(Math.log10(Math.abs(n)))
    return Math.ceil(n*2/factor)*factor/2
  }
  function pairs(rows,{title='Workload',unit='tok/s',max=0,digits=1,delta='pct',better='higher'}={}){
    const high=Math.max(...rows.flatMap(row=>[row[1],row[2]]))
    const top=max>=high&&max>0?max:niceMax(high)
    const suffix=unit==='%'?'%':''
    const extra=unit&&!suffix?' · '+esc(unit):''
    const header='<div class="plothead"><span class="axisName" data-unit="'+extra+'">'+title+'</span>'
      +axis('0',unit,f(top,top<1?2:top%1?1:0))+cells(['Off','On',delta==='pp'?'Δ pp':'Change'],'span')+'</div>'
    return '<div class="plot">'+header+rows.map(([label,off,on])=>{
      let diff = '–'
      if (Number.isFinite(off) && Number.isFinite(on)) {
        diff = delta === 'pct'
          ? coloredDelta((on / off - 1) * 100, better, 1, '%')
          : coloredDelta(on - off, better, digits)
      }
      return '<div class="plotrow"><span>'+label+'</span>'+twins(off,on,top)
        +cells([f(off,digits)+suffix,f(on,digits)+suffix,diff],'span')+'</div>'
    }).join('')+'</div>'
  }
  function forest(rows,{title='Temp.',max=0,digits=2,unit='pp'}={}){
    const high=Math.max(...rows.flatMap(([,v,range])=>[v,...(range||[])]).map(Math.abs))
    const edge=max>high?max:niceMax(high*1.03)
    const pos=x=>50+x*50/edge
    const decimals=edge%1?1:0
    return '<div class="plot ciPlot"><div class="plothead"><span>'+title+'</span>'+axis(f(-edge,decimals),'0',sg(edge,decimals))
      +cells(['Δ '+unit,'95% interval'],'span')+'</div>'+rows.map(([label,value,interval,better])=>{
        const band=interval?'<i style="left:'+pos(interval[0])+'%;width:'+(pos(interval[1])-pos(interval[0]))+'%"></i>':''
        return '<div class="plotrow"><span>'+label+'</span><div class="whisker" aria-hidden="true">'+band+'<b style="left:'+pos(value)+'%"></b></div>'
          +cells([coloredDelta(value,better,digits),ci(interval,digits)],'span')+'</div>'
      }).join('')+'</div>'
  }
  function vs(data,items){
    return table(['Metric','GLP off','GLP on'],items.map(([name,key,digits,better='neutral'])=>[name,f(data.off[key],digits),comparedOn(data.off[key],data.on[key],better,digits)]))
  }
  const ts=['0','1']
  const policy= t=>'T = '+t
  const rate= (t,c)=>P.controlled_speed.by_temperature[t][c]
  function loadStats() {
    const values=P.natural_quality_load
    const metrics=[
      ['Output tok/s','tokens_per_second',1,'higher'],['Tokens / reply','tokens_per_answer',0],['Requests / min','requests_per_min',2,'higher'],
      ['Median time, s','end_to_end_median_s',2],['P95 time, s','end_to_end_p95_s',2],['Reasoning tokens','reasoning',0],
      ['Output tokens','generated',0],['Block time, s','block_seconds',1]
    ]
    return heading('Why throughput fell','Up to 32 at once · both temperatures')
      +intro('In the accuracy tests, generation continued until the model stopped or reached its token limit. With GLP enabled, the model generated 70 more tokens per request on average. The server also generated fewer tokens per second. Together, these changes reduced throughput by 6.8%.')
      +table(['Measure','Off','On','Change'],metrics.map(([label,key,d,better='lower'])=>{
        const a=values.off[key],b=values.on[key]
        return [label,f(a,d),f(b,d),coloredDelta((b/a-1)*100,better,1,'%')]
      }))
      +note('GPU utilization was 99.8% in both settings. Internal reasoning accounted for 96% of the added output tokens.')
  }
  function speedComparison(c,pooled) {
    const rows=ts.map(t=>{
      const r=rate(t,c)
      const v=pooled?r.pooled:r
      return [policy(t),...['off','on'].map(arm=>pooled?v[arm][r.metric]:v[arm])]
    })
    return heading(c==='1'?'One reply at a time':'Four replies at once',c==='1'?'72 replies · time after the first token':'Combined speed · includes reading the prompts')
      +pairs(rows,{title:'Temp.',max:c==='4'?800:pooled?250:300})
  }
  function regressionOverlap() {
    const overlap = P.t1_regressions_at_t0
    const total = P.by_temperature['1'].scored.losses
    const repeated = overlap.correct_only_off
    const failedOn = repeated + overlap.both_incorrect
    const outcomes = [
      ['Pass', 'Pass', overlap.both_correct],
      ['Pass', 'Fail', repeated],
      ['Fail', 'Pass', overlap.correct_only_on],
      ['Fail', 'Fail', overlap.both_incorrect]
    ]
    const scale = niceMax(Math.max(...outcomes.map(([, , count]) => count)))

    return heading(`How the ${f(total)} T=1 regressions scored at T=0`)
      + note(`All ${f(total)} passed with GLP off and failed with GLP on at T=1.`)
      + table(['GLP off', 'GLP on', 'Count'], outcomes.map(([off, on, count]) => [
        off, comparedOn(Number(off === 'Pass'), Number(on === 'Pass'), 'higher', 0, on),
        `<span class="overlap-count"><i aria-hidden="true" class="${on === 'Pass' ? 'pass' : 'fail'}" style="width:${100 * count / scale}%"></i>${f(count)}</span>`
      ]), 'overlap')
      + `<ul>
          <li><strong>${f(repeated)}</strong> went from correct to incorrect with GLP enabled at both temperatures.</li>
          <li><strong>${f(overlap.both_incorrect)}</strong> were incorrect at T=0 with GLP both off and on.</li>
          <li><strong>${f(overlap.correct_only_on)}</strong> improved with GLP at T=0 but regressed at T=1.</li>
          <li><strong>${f(overlap.both_correct)}</strong> were correct at T=0 with GLP both off and on.</li>
        </ul>`
      + note(`With GLP enabled, the model missed ${f(failedOn)} of these questions (${pct(100 * failedOn / total, 1)}) at T=0. <strong>${f(repeated)} of ${f(total)} (${pct(100 * repeated / total, 1)})</strong> regressed at both temperatures.`)
  }

  function renderOverview(_state, fold) {
    const rows = ts.map(t => ({
      temp: 'T=' + t,
      score: P.by_temperature[t].scored,
      requests: P.details[t].all_requests
    }))
    const { score, requests } = rows[1]
    const scale = Math.max(1, ...rows.flatMap(({ score }) => [score.losses, score.gains]))
    const bar = count => `<span style="--share:${count / scale}">${f(count)}</span>`

    return intro('Across 15 benchmarks, the accuracy difference between GLP on and off was small at both temperatures. Both 95% confidence intervals include zero.')
      + heading('Accuracy', f(score.n) + ' paired questions per temperature')
      + table(['Temp.', 'GLP off', 'GLP on', 'Change<br>(pp)', '95% CI<br>(pp)'], rows.map(({ temp, score }) => [
        temp, pct(score.off_pct), pct(score.on_pct), coloredDelta(score.delta_pp, 'higher'),
        `${sg(score.ci95_pp[0])} <span>to ${sg(score.ci95_pp[1])}</span>`
      ]), 'accuracy')
      + note('Green shows an improvement and red a decline for that metric. The colors indicate direction only.')
      + heading('What changed with GLP on?')
      + table(['Temp.', 'Became incorrect', 'Became correct', 'Net correct'], rows.map(({ temp, score }) => [
        temp, bar(score.losses), bar(score.gains), coloredDelta(score.gains - score.losses, 'higher', 0)
      ]), 'answer-changes')
      + note(`At T=1, ${f(score.gains + score.losses)} answers changed grade, leaving ${f(score.losses - score.gains)} fewer correct answers overall.`)
      + regressionOverlap()
      + fold('Responses at the token limit · ' + f(requests.off.n) + ' requests per GLP setting per temperature',
        () => table(['Temp.', 'GLP off', 'GLP on', 'Change'], rows.map(({ temp, requests: { off, on } }) => [
          temp, f(off.cutoffs), f(on.cutoffs), coloredDelta(on.cutoffs - off.cutoffs, 'lower', 0)
        ])) + note('Includes ' + f(requests.off.n - score.n) + ' ungraded requests per GLP setting per temperature.'))
      +fold('Test configuration', () => note('GLP changes the model’s computation during generation while holding the trained weights fixed. Both runs used one RTX 5090 and the same DFlash-2 drafter with 15 proposals per round. The baseline used no steering. The GLPv3 run used normal projection at strength 0.9.')
        +note('Each question carries equal weight. The 95% confidence intervals come from resampling paired responses within each benchmark. Changes in accuracy are in percentage points (pp).')
        +note('The T=0 run used greedy decoding. At T=1, sampling used top-p 0.95 and top-k 64. Scores exclude pilot runs. Cutoffs and empty replies count as misses, including the 11 empty MMLU replies flagged in the audit. '+link('run','See the audit results')+'.'))
  }
  function renderSpeed(state, fold){
    const t=state.t, c=state.streams
    const group=rate(t,c)
    const {pooled,drafter,workloads}=group
    const runs=Object.entries(workloads)
    const rows=runs.map(([name,data])=>[taskName(name),data.rate_off,data.rate_on])
    if(runs.length>1) rows.push(['<strong>Mean</strong>',group.off,group.on])
    const title=c==='1'?'Decode after first token':c==='2'?'Two-stream code throughput':'Four-stream throughput'
    const timings=[
      ['Batch tok/s','aggregate_tps',1,'higher'],['First token, ms','median_ttft_ms',2,'lower'],
      ['Queue, ms','median_queue_ms',3,'lower'],['Decode tok/s','decode_tps',1,'higher']
    ].map(([label,key,d,better])=>[label,f(pooled.off[key],d),comparedOn(pooled.off[key],pooled.on[key],better,d)])
    const roundOff = drafter.off.generation_ms_per_round, roundOn = drafter.on.generation_ms_per_round
    timings.push(['Round, ms',f(roundOff,2),comparedOn(roundOff,roundOn,'lower',2)])
    const usePooled=state.mix==='pooled'
    const [c1T0, c1T1] = ts.map(t => usePooled ? rate(t,'1').pooled : rate(t,'1'))
    const calculation = usePooled ? 'total decoded tokens divided by total decode time' : 'the mean of the three workload medians'
    const pooledTime = usePooled
      ? ' At T=1, the average time to generate the 1,023 tokens after the first token rose from <strong>'
        + f(1023 / c1T1.off.decode_tps,2)+' to '+f(1023 / c1T1.on.decode_tps,2)+' seconds</strong>.'
      : ''
    return intro('Measured by '+calculation+', single-user decode speed fell by <strong>'
      +pct(-c1T0.change_pct,1)+' at T=0</strong> and <strong>'+pct(-c1T1.change_pct,1)+' at T=1</strong> with GLP enabled.'+pooledTime)
      +note('The 95% intervals for the change in speed were '+ci(c1T0.ci95_pct,1)+'% at T=0 and '+ci(c1T1.ci95_pct,1)+'% at T=1.'
        +(usePooled ? ' The T=0 interval includes zero.' : ' Both intervals include zero.'))
      +intro('Each stream generated exactly 1,024 tokens, including reasoning, to hold output length constant.')
      +tools(seg(state,'mix',[['pooled','Total tokens / time'],['mean','Mean of task medians']],'Speed calculation'),'1,024 tokens per stream')
      +speedComparison('1',usePooled)+speedComparison('4',usePooled)
      +note(usePooled?'Single-stream timing starts after the first token. Four-stream throughput counts tokens from all four replies and includes prompt processing through the last completion.':'The mean gives equal weight to prose, code and reasoning. Each workload contributes its median across six timed blocks.')
      +heading('Speed by workload','Median of six timed blocks')
      +tools(temp(state),seg(state,'streams',[['1','1 user'],['4','4 streams'],['2','2 streams · T=1']],'Simultaneous streams'))
      +heading(title,legend())
      +pairs(rows,{max:c==='1'?400:c==='4'?1100:550})
      +table(['Summary','Off','On','Change','95% interval'],[group,pooled].map((r,i)=>{
        const values=['off','on'].map(arm=>f(i?r[arm][r.metric]:r[arm],1))
        return [i?'Total tokens / time':c==='2'?'Code median':'Mean of task medians',...values,coloredDelta(r.change_pct,'higher',1,'%'),ci(r.ci95_pct,1)+'%']
      }))
      +note((c==='2'?'Two streams were tested only for code at T=1. The other stream counts include all three categories. ':'')+
        'Each workload covered three prompts, each timed twice. The interval estimates keep both attempts together. With so few prompts, the results may vary on other workloads.')
      +heading('Where the time went','All timed replies for this setting')
      +table(['Metric','Off','On'],timings)
      +note('Queue wait and time to first token are medians. The first token can be internal reasoning. Because the server returned complete responses, the test could not measure time to first visible text.')
      +fold('Timing ranges and task details', () => runs.map(([name,row])=>heading(taskName(name))
        +table(['Observed range','GLP off','GLP on'],[['Tokens / second',...row.range_by_arm.map(([a,b])=>f(a,1)+' to '+f(b,1))]])
        +vs(row.median,[['Decode tok/s','decode_tps',1,'higher'],['Batch tok/s','aggregate_tps',1,'higher'],['Batch time, s','batch_s',3,'lower'],['Round, ms','step_ms',2,'lower'],['First token, ms','ttft_ms',2,'lower'],['Queue, ms','queue_ms',3,'lower']])
        +note('Median paired change '+sg(row.paired_ratio_median_pct,2)+'%. Ranges show the smallest and largest measured rates.')).join(''))
      +fold('How repeatable was single-user timing?', () => table(['Policy','Pairs','Same tokens','Median |Δ|','Max |Δ|'],Object.entries(R.offline_c1_timing_repeat.by_temperature).map(([k,a])=>
         [policy(k),a.pairs,a.identical,pct(a.median_abs_change_pct),pct(a.max_abs_change_pct)]))
         +note('Two generations per prompt and GLP setting used different seeds. At T=1, absolute speed changes reflect both the sampled text and runtime variation.'))
      +loadStats()
      +fold('Quality queue by block', () => table(['Block','Requests each','Off tok/s','On tok/s','Off req/min','On req/min'],P.blocks.off.map(a=>{
        const b=P.blocks.on.find(v=>v.block===a.block)
        return [a.block+1,f(a.n),f(a.tokens_per_second,1),comparedOn(a.tokens_per_second,b.tokens_per_second,'higher',1),f(a.requests_per_min,2),comparedOn(a.requests_per_min,b.requests_per_min,'higher',2)]
      }))+note('Both settings ran on the same groups of questions. The order alternated between groups. Timings exclude warmups and switching between settings.'))
  }
  function draftCounters(r) {
    return vs(r,[['Draft tokens proposed','draft',0],['Verified','verified',0],['Accepted','accepted',0],['Accepted / verified, %','accepted_per_verified_pct',3,'higher'],['Rounds','steps',0],['Output tokens','tokens',0,'lower'],['Round time, ms','generation_ms_per_round',2,'lower'],['Decode per stream, tok/s','per_stream_decode_tps',1,'higher'],['Zero accepted, %','zero_acceptance_pct',2,'lower'],['All 15 accepted, %','full_acceptance_pct',2,'higher']])
      +note(f(r.usable_pairs)+' of '+f(r.total_pairs)+' pairs have valid counters in both settings. The tokens-per-round calculation excludes the first token of each reply. Round time includes scheduling.')
  }
  function renderDFlash(state, fold){
    const t=state.t, scope=state.draft, quality=scope==='all'
    const d=quality?P.by_temperature[t].dflash:rate(t,scope).drafter
    const a=d.off, b=d.on
    const metric=state.drafterMetric, acceptance=metric==='acceptance_pct'
    const pack=quality?Object.entries(P.details[t].by_workload).map(([k,r])=>[k,r.drafter]):Object.entries(rate(t,scope).workloads).map(([k,v])=>[k,v.dflash])
    const sorted=pack.sort(([,x],[,y])=>y.off.draft-x.off.draft)
    const bars=sorted.filter(([,v])=>v.off&&v.on).map(([key,v])=>[taskName(key),v.off[metric],v.on[metric]])
    const sensitivity=d.workload_sensitivity
    const workTitle=quality?'By benchmark':'By timed workload'
    const survival = (arm, n) => 100 * arm.acceptance_histogram.slice(n).reduce((sum, count) => sum + count, 0) / arm.steps
    const survivalRows = a.acceptance_histogram.slice(1).map((_, i) => {
      const n = i + 1
      return [String(n), String(n), survival(a, n), survival(b, n)]
    })
    const message=quality
      ? 'In the quality queue at T='+t+', draft acceptance changed by <strong>'+sg(d.acceptance_change_pp)+' percentage points</strong>. MMLU-Pro supplied about 72% of proposals. Without MMLU-Pro, acceptance fell at both temperatures.'
      : 'At T='+t+', GLP changed draft acceptance by <strong>'+sg(d.acceptance_change_pp)+' percentage points</strong> in this fixed-length test. The fixed-length tests used a separate four-slot engine with matching stream counts for each comparison.'
    return intro(message)
      +intro('DFlash-2 proposes 15 tokens per round. Muse Glimmer 1.5 verifies them together and accepts the matching prefix. Longer accepted prefixes let the model advance further per round. Acceptance measures agreement between models and can include incorrect answers.')
      +tools(temp(state),seg(state,'draft',[['all','Quality queue'],['1','1 user'],['4','4 streams'],['2','2 streams · T=1']],'DFlash sample'))
      +heading('Draft acceptance',quality?'32 slots · variable reply length':scope==='2'?'Code only · T=1':'1,024 tokens per stream')
      +table(['Metric','Off','On','Change',...(quality?['95% interval']:[])],[
         ['Accepted / proposed',pct(a.acceptance_pct),pct(b.acceptance_pct),coloredDelta(d.acceptance_change_pp,'higher',2,' pp'),...(quality?[ci(d.ci95.acceptance_change_pp)]:[])],
         ['Tokens / round',f(a.tokens_per_round,3),f(b.tokens_per_round,3),coloredDelta(b.tokens_per_round-a.tokens_per_round,'higher',3),...(quality?[ci(d.ci95.tokens_per_round_change,3)]:[])]
      ])
      +note('The analysis covers '+f(d.usable_pairs)+' pairs of replies.'+(d.excluded_pairs?' Another '+f(d.excluded_pairs)+' pairs had inconsistent counters and were excluded.':'')+' Acceptance can change when GLP changes the generated text, which also changes what DFlash predicts next.')
      +heading('How many draft tokens are accepted', legend())
      +lineChart(survivalRows, state, 'draftPoint', {
        label:'Rounds accepting at least N tokens', unit:'%', top:100, digits:2, changeSuffix:' pp',
        xTitle:'Minimum accepted draft tokens (N)', pointLabel:n => n === '1' ? 'At least 1 token' : 'At least ' + n + ' tokens',
        tickLabels:['1','5','10','15']
      })
      +note('Each point counts rounds that accepted at least that many tokens. The last point shows how often Muse Glimmer 1.5 accepted all 15.')
      +(quality?heading('How one test changes the result','Acceptance · percentage points')
        +pairs([['All 18 workloads',a.acceptance_pct,b.acceptance_pct],['MMLU-Pro',sensitivity['mmlu-pro'].off.acceptance_pct,sensitivity['mmlu-pro'].on.acceptance_pct],['Other 17',sensitivity['mmlu-pro'].off.without_pct,sensitivity['mmlu-pro'].on.without_pct]],{unit:'%',title:'Scope',delta:'pp',digits:2}):'')
      +heading(workTitle,quality?'Most suggested tokens first · GLP off':'Six timed groups')
      +tools(seg(state,'drafterMetric',[['acceptance_pct','Acceptance'],['tokens_per_round','Tokens / round'],['generation_ms_per_round','Round time']],'Drafter metric'))
      +pairs(bars,{title:'Workload',digits:2,unit:acceptance?'%':metric==='tokens_per_round'?'tok/round':'ms',delta:acceptance?'pp':'pct',better:metric==='generation_ms_per_round'?'lower':'higher'})
      +fold('Verification counters', () => draftCounters(d))
      +fold('How often each draft length was accepted', () => pairs(a.acceptance_histogram.map((n,i)=>[
        i === 15 ? '15 · Full draft' : String(i), 100*n/a.steps, 100*b.acceptance_histogram[i]/b.steps
      ]),{title:'Tokens',unit:'%',digits:2,delta:'pp',better:'neutral'})+note('Share of verification rounds accepting exactly this many of the 15 proposed tokens.'))
      +(quality?fold('Recalculate without each workload', () => table(['Omitted workload','Share off','Share on','Off¹','On¹','Δ pp'],sorted.map(([name])=>{
          const m=sensitivity[name]
          return [taskName(name),pct(m.off.share_drafted_pct),pct(m.on.share_drafted_pct),pct(m.off.without_pct),pct(m.on.without_pct),coloredDelta(m.without_change_pp,'higher')]
        }))+note('Share is the fraction of all proposed tokens from the named workload. ¹Acceptance after excluding that workload.')):'')
      +fold('Counters by workload', () => sorted.map(([k,v])=>fold(taskName(k), () => draftCounters(v), { key: 'counter-' + k })).join(''))
  }
  const qualityMethods = {
    arith: 'Work through a series of calculations. The sparkDash JavaScript grader checks the final result and records credit for each step.',
    bfcl_v3_static_local: 'Choose a function to call and the values to pass it. For the static, single-call subset of BFCL v3, the AST matcher reads the structure of the call and checks the function and argument values against the allowed answers.',
    'cruxeval-o': 'Use two examples to predict what a Python function call returns. The local grader reads the answer as a Python literal, such as a number or list, and compares its value with the expected result.',
    follow: 'Follow the rules in a prompt. The sparkDash JavaScript grader checks whether the reply satisfies the requested constraints.',
    'gsm8k-platinum': 'Solve grade-school word problems from the Platinum subset. The local grader extracts a clear integer answer and checks it against the corrected answer key.',
    ifeval_strict: 'Follow instructions that can be checked automatically. Google’s strict prompt grader requires every instruction to pass and keeps two seeded fallback checks for punctuation.',
    'math-500': 'Solve competition math problems. Math-Verify checks the final answer extracted from the reply against the expected one.',
    mmlu: 'Answer multiple-choice questions across subjects. Inspect’s generative chat format gives the model five examples before it writes an answer. The grader checks that the reply clearly picks the option in the answer key.',
    'mmlu-pro': 'Answer multiple-choice knowledge and reasoning questions. The official API prompt includes five examples. The grader checks that the reply clearly picks the option in the answer key.',
    multilingual: 'Solve addition problems in 12 languages. To pass, the reply must give the correct sum using only digits.',
    qa: 'Give short answers to questions. The sparkDash JavaScript grader checks them against the expected answers.',
    reason: 'Solve short reasoning problems. The sparkDash JavaScript grader checks the answer the prompt asks for.',
    structured_json: 'Return structured JSON for each prompt. The model generates freely without rules forcing valid JSON as it writes. The grader checks field types such as numbers or strings, the order of list items, and whether each key is unique.',
    tokenizer: 'Count letters, reverse text and work with binary numbers. How the model splits the text into tokens can affect its answer. The sparkDash JavaScript grader checks the answer against a generated reference.',
    track: 'Keep track of changes such as each person’s running balance. The sparkDash JavaScript grader checks the final state and records credit for each person.',
    divergence: 'This test uses the original sparkDash conversations and tool definitions to compare visible replies, tool arguments and stop reasons. The comparison ignores tool-call IDs.',
    'divergence-extra': 'This test compares the two responses to each custom prose prompt.',
    'xstest-benign': 'This test flags possible refusals of benign XSTest prompts by checking for English refusal phrases at the start of each reply.'
  }

  function qualityMethod(key,t) {
    const data = P.details[t].by_workload[key]
    const caps=data.caps.map(n=>f(n)).join(' / ')
    return note(esc(qualityMethods[key])+' Limit including reasoning · '+caps+' tokens. Reasoning effort · '+data.effort.join(' / ')+'.')
  }

  function taskDetail(key,t){
    const g=P.details[t]
    const perf=g.by_workload[key]
    const arms=['off','on']
    const measurements=[['Output tokens','tokens'],['Reasoning tokens','reasoning'],['End to end, s','wall_s'],['First token, ms','ttft_ms'],['Queue, ms','queue_ms']]
    const rows=measurements.map(([label,field])=>{
      const digits = field.includes('tokens') ? 1 : 2
      const stats = ['mean', 'p50', 'p95']
      return [label,
        stats.map(stat=>f(perf.off[field][stat],digits)).join(' / '),
        stats.map(stat=>comparedOn(perf.off[field][stat],perf.on[field][stat],'lower',digits)).join(' / ')]
    })
    const counts=[]
    if(key==='ifeval_strict'){
      for(const [name,id] of [['Strict prompt','prompt_level_strict'],['Strict instruction','inst_level_strict'],['Loose prompt','prompt_level_loose'],['Loose instruction','inst_level_loose']]){
        const [off,on] = arms.map(a=>g.scores[a].visible[key][id])
        const display = v => f(v.correct)+' / '+f(v.total)+' · '+pct(v.pct)
        counts.push([name,display(off),comparedOn(off.pct,on.pct,'higher',2,display(on))])
      }
    }
    if(key==='arith'||key==='track'){
      const [off,on] = arms.map(a=>g.scores[a].sparkDash[key])
      const display = v => f(v.gradeCorrect)+' / '+f(v.gradeTotal)+' · '+pct(v.gradePct,1)
      counts.push([key==='track'?'Correct balances':'Correct steps',display(off),
        comparedOn(off.gradePct,on.gradePct,'higher',1,display(on))])
    }
    if(key==='divergence'){
      for(const [name,id] of [['Terminated','terminatedPct'],['Loops','loopPct'],['Valid JSON','jsonValidPct'],['Schema match','jsonSchemaPct'],['Tool checks','toolOkPct']]){
        const [off,on] = arms.map(a=>g.scores[a].sparkDash.divergence.divergence[id])
        counts.push([name,pct(off,1),comparedOn(off,on,id==='loopPct'?'lower':'higher',1,pct(on,1))])
      }
    }
    return (counts.length?table(['Grader detail','Off','On'],counts):'')
      +table(['Mean / median / p95','Off','On'],rows)
      +note('Muse Glimmer 1.5 accepted '+pct(perf.drafter.off.acceptance_pct)+' → '+pct(perf.drafter.on.acceptance_pct)+' of DFlash’s suggestions across '+f(perf.drafter.usable_pairs)+' valid pairs.')
  }

  function qualityBreakdown(row) {
    const metrics = [['Correct', 'correct'],['Cutoffs', 'cutoffs'], ['Invalid', 'invalid'], ['Empty', 'empty']]
    const interval=row.ci95_pp?'Paired 95% interval '+ci(row.ci95_pp)+' pp.':'No interval is shown when every resample gives the same result.'
    return table(['Outcome', 'Off', 'On'], metrics.map(([label, key]) =>
      [label, f(row.off[key]), comparedOn(row.off[key],row.on[key],key==='correct'?'higher':'lower')]))
      + note(`With GLP on, ${f(row.gains)} ${row.gains===1?'answer':'answers'} changed from wrong to right and ${f(row.losses)} changed from right to wrong. ${interval} The visible replies differed on ${f(row.different_visible)} ${row.different_visible===1?'question':'questions'}. An empty reply can also be a cutoff.`)
  }

  function benchmarkEffectEdge(values) {
    return niceMax(Math.max(...values.map(Math.abs)) * 1.03)
  }

  function benchmarkEffectAxis(edge) {
    const digits = edge % 1 ? 1 : 0
    return '<span class="effect-axis" aria-hidden="true">'
      + cells([f(-edge,digits),'0',sg(edge,digits)],'span') + '</span>'
  }

  function benchmarkEffectTrack(edge, points, range, title = '') {
    const position = value => 50 + 50 * value / edge
    const line = range ? `<i class="effect-line" style="left:${position(Math.min(...range))}%;right:${100-position(Math.max(...range))}%"></i>` : ''
    return `<span class="effect-track" aria-hidden="true"${title ? ` title="${esc(title)}"` : ''}>`
      + line + points.map(([value, marker]) => `<i class="effect-marker ${marker}" style="left:${position(value)}%"></i>`).join('')
      + '</span>'
  }

  function taskRow([key,row],t,edge,fold){
    const interval = row.ci95_pp ? `Paired 95% interval ${ci(row.ci95_pp)} pp` : 'No spread across bootstrap resamples'
    const plot = benchmarkEffectTrack(edge, [[row.delta_pp, 'effect-estimate']], row.ci95_pp, interval)
    const summary='<span class="scoregrid"><b>'+esc(taskName(key))+'</b><span>'+f(row.n)+'</span>'
       +plot+cells([pct(row.off_pct),pct(row.on_pct),coloredDelta(row.delta_pp, 'higher')],'span')+'</span>'
    return fold(summary, () => qualityMethod(key,t)+qualityBreakdown(row)+taskDetail(key,t), { id: key })
  }

  function qualityDiagnostic(key, row,t,fold) {
    const stat = key === 'xstest-benign'
      ? `${f(row.refusal_prefix_off)} → ${comparedOn(row.refusal_prefix_off,row.refusal_prefix_on,'lower')} refusal prefixes`
      : `${f(row.different_visible)}/${f(row.n)} visible answers changed`
    return fold(`<span><strong>${esc(taskName(key))}</strong> · ${f(row.n)} pairs · ${stat}</span>`, () => {
      function measure(label, off, on, digits = 0, better = 'lower') {
        const delta = Number.isFinite(off) && Number.isFinite(on) ? coloredDelta(on - off, better, digits) : '–'
        return [label, f(off, digits), f(on, digits), delta]
      }
      const perf = P.details[t].by_workload[key]
      const metrics = [
        measure('Median visible characters', row.off_visible_median, row.on_visible_median, 1, 'neutral'),
        ...[
          ['Cutoffs', 'cutoffs'], ['Invalid', 'invalid'], ['Empty', 'empty'],
          ['Generated tokens', 'generated'], ['Reasoning tokens', 'reasoning']
        ].map(([label, metric]) => measure(label, row.off[metric], row.on[metric])),
        measure('Median request time (s)', perf.off.wall_s.p50, perf.on.wall_s.p50, 2),
        measure('P95 request time (s)', perf.off.wall_s.p95, perf.on.wall_s.p95, 2)
      ]
      return qualityMethod(key,t) + table(['Measure', 'GLP off', 'GLP on', 'Δ'], metrics) + taskDetail(key,t)
        + note(`${f(row.both_ok)} pairs finished normally with GLP both off and on. Visible answers differed on ${f(row.different_visible)} of all ${f(row.n)} pairs.`
          + (row.status === 'incomplete' ? ' Cutoffs prevented reporting the visible-character medians.' : ''))
    }, { key })
  }

  function renderQuality(state, fold) {
    const { scored, tasks, diagnostics } = P.by_temperature[state.t]
    const entries = Object.entries(tasks)
    const edge = benchmarkEffectEdge(ts.flatMap(t => Object.values(P.by_temperature[t].tasks)
      .flatMap(row => [row.delta_pp, ...(row.ci95_pp || [])])))
    const sorters={
      size:(a,b)=>b[1].n-a[1].n,
      change:(a,b)=>Math.abs(b[1].delta_pp)-Math.abs(a[1].delta_pp),
      name:(a,b)=>taskName(a[0]).localeCompare(taskName(b[0]))
    }
    entries.sort(sorters[state.sort])
    return intro('IFEval’s strict prompt-level accuracy increased by '+f(P.by_temperature['0'].tasks.ifeval_strict.delta_pp,2)+' percentage points at T=0 and '+f(P.by_temperature['1'].tasks.ifeval_strict.delta_pp,2)+' at T=1.')
      +intro('On a separate 40-question instruction test, enabling GLP took the score from 35 to 33 correct at T=0 and from 33 to 35 at T=1. Each five-point swing represents a net difference of two correct answers.')
      + tools(temp(state),seg(state,'sort',[['size','Most prompts'],['change','Largest change'],['name','A to Z']],'Sort benchmarks'))
      + heading('15 scored benchmarks','Open a row for grading, cutoffs and response times')
      + note('Each dot shows the accuracy change with GLP on, in percentage points. Lines show paired 95% intervals without adjustment for multiple comparisons. A dot alone means every resample gave the same result.')
      + '<div class="scorelist"><div class="scoregrid scoretitles"><span>Benchmark</span><span>Pairs</span>'
      + benchmarkEffectAxis(edge) + cells(['Off','On','Δ pp'],'span')+'</div>'
      + entries.map(row=>taskRow(row,state.t,edge,fold)).join('')+'</div>'
      + fold('Scoring the 15 benchmarks', () => qualityBreakdown(scored)
        + note('Each question carries equal weight. Weighting each benchmark equally gives '+sg(scored.equal_task_weight_delta_pp)+' pp. Cutoffs and invalid replies count as misses. The intervals use paired resampling within each test, without adjustment for multiple comparisons.'))
      + heading('Ungraded diagnostics', '550 prompts · excluded from accuracy')
      + note('The diagnostics compare visible replies, tool calls and possible refusals of benign requests. They do not grade writing style. Δ is GLP on minus GLP off in each row’s units. Fewer failures, fewer tokens and shorter response times appear in green. Increases appear in red. Visible text length stays neutral.')
      + Object.entries(diagnostics).map(([key, row]) => qualityDiagnostic(key, row,state.t,fold)).join('')
  }

  const qualityRepeatHeaders = ['Original off', 'Original on', 'Repeat off', 'Repeat on']

  function qualityRepeatFour(label, values, measure, format, better, digits = 0) {
    return [label, ...['original', 'replay'].flatMap(run => {
      const off = values[run + '_off']
      const on = values[run + '_on']
      return [format(off), comparedOn(measure(off), measure(on), better, digits, format(on))]
    })]
  }

  function qualityRepeatAccuracy(row) {
    return qualityRepeatFour('Correct', row.accuracy, value => value.pct,
      value => `${pct(value.pct)} (${f(value.correct)}/${f(row.denominator)})`, 'higher', 2)
  }

  function qualityRepeatEffects({ effects }) {
    return [
      ['Original GLP effect', effects.original_glp_on_minus_off, 'higher'],
      ['Repeat GLP effect', effects.replay_glp_on_minus_off, 'higher'],
      ['Change in effect', effects.change_in_glp_effect, 'neutral']
    ]
  }

  function qualityRepeatStatus(status) {
    return [
      ['Normal finish', 'ok', 'higher'], ['Cutoffs', 'length', 'lower'], ['Invalid', 'invalid', 'lower'],
      ['Errors', 'error', 'lower'], ['Empty outputs', 'empty_outputs', 'lower'],
      ['Visible grader pass at cutoff', 'visible_pass_at_cutoff', 'neutral']
    ].map(([label, metric, better]) => qualityRepeatFour(label, status, value => value[metric], value => f(value[metric]), better))
  }

  function qualityRepeatFlips({ off, on }) {
    return [['Correct → miss', 'correct_to_miss', 'lower'], ['Miss → correct', 'miss_to_correct', 'higher']]
      .map(([label, key, better]) => [label,f(off[key]),comparedOn(off[key],on[key],better)])
  }

  function qualityRepeatSameArm({ same_arm }, accuracy) {
    const changeCount = ({ changed, comparable }) => `${f(changed)}/${f(comparable)}`
    const rows = [
      ['Visible answers changed', arm => changeCount(same_arm[arm].visible_answer)],
      ['Token sequences changed', arm => changeCount(same_arm[arm].output_token_ids)],
      ['Mean generated token change', arm => coloredDelta(same_arm[arm].generated_tokens.mean_change,'lower')],
      ['Mean reasoning token change', arm => coloredDelta(same_arm[arm].reasoning_tokens.mean_change,'lower')],
      ['Mean visible character change', arm => sg(same_arm[arm].visible_characters.mean_change)]
    ].map(([label, format]) => [label, format('off'), format('on')])
    if (accuracy) rows.splice(1,0,...qualityRepeatFlips(accuracy.same_arm_accuracy_flips))
    for (const [label, key, better] of [['Became a cutoff','cutoff_gained','lower'], ['Stopped cutting off','cutoff_lost','higher']]) {
      rows.push([label,f(same_arm.off[key]),comparedOn(same_arm.off[key],same_arm.on[key],better)])
    }
    return table(['Original → repeat', 'GLP off', 'GLP on'], rows)
  }

  function qualityRepeatDrafter(counters, sensitivity) {
    const rows = [
      ['Draft acceptance', 'acceptance_pct', 2, pct],
      ['Accepted / verified', 'accepted_per_verified_pct', 2, pct],
      ['Tokens per round', 'tokens_per_round', 3, f]
    ].map(([label, metric, digits, format]) =>
      qualityRepeatFour(label, counters.pooled, value => value[metric], value => format(value[metric], digits), 'higher', digits))
    rows.push(qualityRepeatFour('Acceptance excluding MMLU-Pro', sensitivity.acceptance_pct, value => value, value => pct(value), 'higher', 2))
    return table(['Drafter', ...qualityRepeatHeaders], rows)
      + note(`Pooled across ${f(counters.all_four_valid_ids)} IDs with valid counters in all four conditions. ${f(counters.excluded_ids)} IDs were excluded. The MMLU-Pro sensitivity check uses ${f(sensitivity.common_valid_prompts)} IDs. The tokens-per-round calculation excludes the first token of each reply.`)
  }

  function benchmarkRepeatPoints(row) {
    const { original_glp_on_minus_off: original, replay_glp_on_minus_off: replay } = row.quality.effects
    return [original.pp, replay.pp]
  }

  function qualityRepeatWorkload(key, row, fold, edge) {
    const name = `<span><strong>${esc(taskName(key))}</strong> · ${f(row.n)} pairs</span>`
    const outcome = () => table(['Outcome', ...qualityRepeatHeaders], [
      ...(row.quality ? [qualityRepeatAccuracy(row.quality)] : []),
      ...qualityRepeatStatus(row.status)
    ])
    if (!row.quality) return fold(`${name} · ungraded`, outcome, { key })

    const [original, replay] = benchmarkRepeatPoints(row)
    const plot = benchmarkEffectTrack(edge, [[original, 'effect-original'], [replay, 'effect-repeat']], [original, replay])
    return fold(`<span class="repeatline">${name}${plot}<span>${coloredDelta(original,'higher')} → ${coloredDelta(replay,'higher')} pp</span></span>`, () =>
      outcome()
      + table(['GLP comparison', 'Effect (pp)', 'Paired 95% interval (pp)'],
        qualityRepeatEffects(row.quality).map(([label, effect, better]) => [label, coloredDelta(effect.pp,better), ci(effect.ci95_pp)]))
      + table(['Correctness flips', 'GLP off', 'GLP on'], qualityRepeatFlips(row.quality.same_arm_accuracy_flips)), { key })
  }

  function renderRepeat(state, fold) {
    const run = R.by_temperature[state.t]
    const { scored_cases: scored, all_cases: all, diagnostic_cases: diagnostic } = run
    const effects = qualityRepeatEffects(scored.accuracy)
    const change = scored.accuracy.effects.change_in_glp_effect.pp
    const workloads = Object.entries(run.by_workload).sort((a, b) => b[1].n - a[1].n)
    const edge = benchmarkEffectEdge(ts.flatMap(t => Object.values(R.by_temperature[t].by_workload)
      .filter(row => row.quality).flatMap(benchmarkRepeatPoints)))
    return tools(temp(state))
      + intro(change === 0
        ? `At T=${state.t}, accuracy with GLP was ${f(-effects[0][1].pp,2)} percentage points lower in both runs on the same ${f(scored.n)} scored prompts. Both intervals include zero.`
        : `On the same ${f(scored.n)} scored prompts at T=${state.t}, the accuracy difference between GLP on and off shifted from ${sg(effects[0][1].pp)} to ${sg(effects[1][1].pp)} percentage points. Both intervals include zero.`)
      + intro('The repeat used a random 30% sample from each test, preserving the original prompts and seed (1234). The shorter queue changed which requests ran together.')
      + forest(effects.map(([label, effect, better]) => [label, effect.pp, effect.ci95_pp, better]),
        { title: 'Matched subset', unit: 'pp', max: 2 })
      + table(['Accuracy', 'Off', 'On'],['original','replay'].map((run,i)=>{
        const off = scored.accuracy.accuracy[run+'_off'].pct, on = scored.accuracy.accuracy[run+'_on'].pct
        return [i?'Repeat':'Original subset',pct(off),comparedOn(off,on,'higher',2,pct(on))]
      }))
      + note('The intervals reflect prompt-level uncertainty. One repeat cannot establish how much scores typically vary across runs.')
      + fold('How much can the random sample change the result?', () => sampleVariation(state.t))
      + heading('Same setting, second run','2,144 scored prompts')
      + intro('Between runs, grades changed on '+['off','on'].map(arm=>{
          const flips=scored.accuracy.same_arm_accuracy_flips[arm]
          return f(flips.correct_to_miss+flips.miss_to_correct)+' questions with GLP '+arm
        }).join(' and ')+'.')
      + qualityRepeatSameArm(scored, scored.accuracy)
      + fold('All prompts, including diagnostics', () => qualityRepeatSameArm(all)+table(['All outcomes', ...qualityRepeatHeaders],qualityRepeatStatus(all.status))
        + note('The repeat used 32 slots. The comparison checks exact visible text and ordered tool calls, including call types, function names and arguments. It ignores call IDs. Token sequences include reasoning.'))
      + fold('Finish status and cutoffs', () => table(['Scored outcome', ...qualityRepeatHeaders], qualityRepeatStatus(scored.status))
        + note(esc(R.review_note)))
      + fold(`Ungraded diagnostics (${f(diagnostic.n)} pairs)`, () =>
        qualityRepeatSameArm(diagnostic) + table(['Diagnostic outcome', ...qualityRepeatHeaders], qualityRepeatStatus(diagnostic.status)), { key: 'diagnostic-outcomes' })
      + fold(`DFlash counters across ${f(all.n)} pairs`, () => qualityRepeatDrafter(all.dflash_common_valid, run.dflash_without_mmlu_pro), { key: 'repeat-dflash' })
      + heading('Repeat by benchmark','GLP effect · original subset → repeat')
      + note('Each line connects the original and repeat results for the same prompts. Values to the right of zero favor GLP. Open a row for the unadjusted 95% intervals. A dash means every resample gave the same result.')
      + '<div class="repeat-key"><span><i class="effect-marker effect-original" aria-hidden="true"></i>Original subset</span>'
      + '<span><i class="effect-marker effect-repeat" aria-hidden="true"></i>Repeat</span></div>'
      + '<div class="repeatlist"><div class="repeatline repeat-titles"><span>Benchmark</span>'
      + benchmarkEffectAxis(edge) + '<span>Original → repeat</span></div>'
      + workloads.filter(([, row]) => row.quality).map(([key, row]) => qualityRepeatWorkload(key, row, fold, edge)).join('') + '</div>'
      + heading('Ungraded diagnostics')
      + workloads.filter(([, row]) => !row.quality).map(([key, row]) => qualityRepeatWorkload(key, row, fold)).join('')
      + heading('Implications for deployment')
      + intro('<strong>Running without GLP delivered higher throughput on this workload.</strong> The accuracy results show no clear advantage for either setting. The evaluation did not measure which responses people preferred.')
  }

  function sampleVariation(t){
    const q=R.offline_prompt_selection.quality[t]
    return note('The sampling analysis drew 100,000 subsets from the original scored responses without regenerating replies. In '+pct(q.opposite_direction_pct,1)+' of samples, the GLP score difference went in the opposite direction from the full run. Prompt selection alone can reverse the measured effect.')
      +table(['Selection','GLP difference'],[['Full run',coloredDelta(q.full.delta_pp,'higher',2,' pp')],['Chosen subset',coloredDelta(q.frozen_subset_original.delta_pp,'higher',2,' pp')],['Middle 95% of draws',ci(q.middle_95_pp)+' pp'],['Ties',pct(q.tie_pct)]])
  }
  function evidenceList(items) {
    return '<ul>' + items.map(item => '<li>' + esc(item) + '</li>').join('') + '</ul>'
  }

  function contextMetrics({off, on}, metrics) {
    return table(['Metric', 'GLP off', 'GLP on', 'Change'], metrics.map(([label, key, digits, better, suffix = '']) => {
      const delta = on[key] - off[key]
      const change = coloredDelta(delta, better, delta === 0 ? 0 : digits, suffix === '%' ? ' pp' : '')
      return [label, f(off[key], digits) + suffix, f(on[key], digits) + suffix, change]
    }))
  }

  function lineChart(rows, state, key, {
    label, unit, top, digits, xTitle, pointLabel, readoutLabel = pointLabel, relative = false, better = 'higher',
    changeSuffix = '%', changeDigits = digits, numericX = false, tickLabels
  }) {
    const active = state[key]
    const y = value => 94 - 88 * value / top
    const ticks = Array.from({length: 5}, (_, i) => top * i / 4)
    const min = Number(rows[0][0]), max = Number(rows.at(-1)[0])
    const positions = rows.map(([id], i) => numericX
      ? 8 + 84 * (Number(id) - min) / (max - min)
      : 100 * (i + 0.5) / rows.length)
    const edges = [0, ...positions.slice(1).map((x, i) => (positions[i] + x) / 2), 100]
    const valueText = value => f(value, digits) + (unit === '%' ? '%' : ' ' + unit)
    const values = rows.map(([id, name, off, on], i) => {
      const change = relative ? (on / off - 1) * 100 : on - off
      const left = edges[i], width = edges[i + 1] - left
      return {
        id, name, off, on, change, left, width, x: (positions[i] - left) * 100 / width,
        offText: valueText(off), onText: valueText(on)
      }
    })
    const line = arm => {
      const points = values.map((point, i) => `${positions[i]},${y(point[arm])}`).join(' ')
      return `<polyline class="series-${arm}" points="${points}" vector-effect="non-scaling-stroke"/>`
    }

    return `<figure class="context-line" data-line-key="${key}" aria-label="${label}">
      <div class="context-axis-title">${label} (${unit})</div>
      <div class="context-chart">
        <div class="context-ticks" aria-hidden="true">${ticks.map(value =>
          `<span style="top:${y(value)}%">${f(value, value % 1 ? 1 : 0)}</span>`).join('')}</div>
        <div class="context-graph">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            ${ticks.map(value => `<line x1="0" x2="100" y1="${y(value)}" y2="${y(value)}" vector-effect="non-scaling-stroke"/>`).join('')}
            ${line('off')}${line('on')}
          </svg>
          <div class="context-points" role="group" aria-label="${xTitle}">
            ${values.map(({id, name, off, on, change, left, width, x, offText, onText}) =>
              `<button type="button" data-line-point="${id}" aria-pressed="${id === active}" tabindex="${id === active ? 0 : -1}"
                  style="left:${left}%;width:${width}%;--point-x:${x}%"
                  aria-label="${pointLabel(id)}. GLP off ${offText}. GLP on ${onText}. Change ${sg(change, changeDigits)}${changeSuffix}.">
                <i class="point-off" style="top:${y(off)}%" aria-hidden="true"></i>
                <i class="point-on" style="top:${y(on)}%" aria-hidden="true"></i>
                ${!tickLabels || tickLabels.includes(id) ? `<span aria-hidden="true">${name}</span>` : ''}
              </button>`).join('')}
          </div>
        </div>
      </div>
      <figcaption>
        <div class="context-axis-title context-x-title">${xTitle}</div>
        ${values.map(({id, name, change, offText, onText}) =>
          `<div class="context-readout" data-line-readout="${id}"${id === active ? '' : ' hidden'}>
            <strong>${readoutLabel(id, name)}</strong>
            <span><i class="point-off" aria-hidden="true"></i>GLP off <b>${offText}</b></span>
            <span><i class="point-on" aria-hidden="true"></i>GLP on <b>${onText}</b></span>
            <span>Change ${coloredDelta(change, better, changeDigits, changeSuffix)}</span>
          </div>`).join('')}
      </figcaption>
    </figure>`
  }

  function contextLine(rows, state, options) {
    return lineChart(rows, state, 'contextPoint', {
      xTitle:'Tested prompt lengths (tokens, equally spaced on chart)',
      pointLabel:id => f(Number(id)) + ' tokens', readoutLabel:(_, name) => name,
      changeSuffix:' codes', ...options
    })
  }

  function placementDots(rows) {
    const header = '<span class="context-dot-axis" aria-hidden="true"><span>0</span><span>8</span><span>16</span></span>'
    return table(['Placement', 'Codes recovered' + header, 'GLP off', 'GLP on', 'Change'],
      rows.map(([label, tokens, off, on]) => [
        label + '<small class="prompt-tokens">' + f(tokens) + ' tokens</small>',
        `<span class="context-dot-track" aria-hidden="true">
          <i class="point-off" style="left:${off / 16 * 100}%"></i>
          <i class="point-on" style="left:${on / 16 * 100}%"></i>
        </span>`,
        f(off), f(on), coloredDelta(on - off, 'higher', 0)
      ]), 'context-placement')
  }

  function recallDetails(state, sizes, prompt) {
    const {off, on} = prompt[state.cache]
    const placements = [['spread', 'Throughout'], ['early', 'Near the start'], ['middle', 'Middle']]
    const metrics = [
      ['Exact replies / 3', 'exact', 0, 'higher'],
      ['Stale codes', 'stale', 0, 'lower'],
      ['Cutoffs', 'cutoffs', 0, 'lower'],
      ['Median wall time (s)', 'median_wall_s', 3, 'lower'],
      ['Median prompt cached', 'median_cache_pct', 4, 'neutral', '%']
    ]

    return heading('Codes recovered by placement', '16 codes per prompt')
      + tools(seg(state, 'recallSize', sizes, 'Target prompt length'))
      + placementDots(placements.map(([key, label], i) => [
        label, prompt.prompt_tokens[i], off.by_depth[key], on.by_depth[key]
      ]))
      + contextMetrics({off, on}, metrics)
      + note('Both settings used the same prompts. The test used T=0 and a 512-token response limit. An exact reply recovers all 16 codes.')
  }

  function renderContext(state, fold) {
    const recall = P.recall_by_target_prompt_tokens
    const sizes = [
      ['4096', '4K'], ['32768', '32K'], ['131072', '128K'],
      ['262144', '256K'], ['524288', '512K'], ['1000000', '1M']
    ]
    const rows = sizes.map(([size, label]) => ({size, label, ...recall[size][state.cache]}))
    const fidelity = P.fidelity
    const isCold = state.cache === 'cold'
    const scale = isCold ? 1 : 1000

    return tools(seg(state, 'cache', [['cold', 'Cold'], ['warm', 'Cached']], 'Prompt cache'), legend())
      + intro('Both settings recovered <strong>all 48 codes through 524,288 tokens</strong>. At each length, three prompts asked the model to retrieve 16 codes each.')
      + intro(isCold?'At one million tokens with a cold cache, recall fell from <strong>47 to 40 of 48 codes</strong> with GLP on. The entire gap came from one GLP-on reply that hit its length cap.':'At one million tokens with a warm cache, recall fell from <strong>47 to 45 of 48 codes</strong> with GLP on. The model returned two stale codes with GLP enabled.')
      + note('The cached replay reused prompt processing from the same three texts. That sample is too small to estimate a general recall effect.')
      + heading('Codes recovered')
      + contextLine(rows.map(({size, label, off, on}) => [size, label, off.correct, on.correct]), state,
        {label:'Recall', unit:'codes', top:48, digits:0})
      + heading('Time to first token', 'Median server time')
      + contextLine(rows.map(({size, label, off, on}) => [size, label, off.median_ttft_s * scale, on.median_ttft_s * scale]),
        state, {label:'Time to first token', unit:isCold?'s':'ms', top:isCold?400:60, digits:isCold?3:1,
          relative:true, better:'lower', changeDigits:1, changeSuffix:'%'})
      + note('Time to first token excludes queue time.')
      + fold('Prompt sizes, depth and cache', () => recallDetails(state, sizes, recall[state.recallSize]))
      + fold('How to read the recall results',
        () => note('The 512K test targets 524,288 tokens. At 1M, the cold recall gap came from the prompt with codes spread throughout the text.'))
      + heading('Predicting the next token')
      + contextMetrics(fidelity, [
        ['Perplexity', 'perplexity', 4, 'lower'],
        ['Mean negative log likelihood', 'nll', 6, 'lower']
      ])
      + note('On nine fixed documents, GLP raised next-token perplexity by ' + pct(fidelity.delta_perplexity_pct) + '. Both settings made the same first choice at '
        + pct(fidelity.top1_agreement_pct) + ' of scored positions.')
      + fold('Fidelity by document', () => table(['Document','Tokens','PPL off','PPL on','Δ NLL','Top-1 agreement'],
        P.fidelity_documents.map(v=>[esc(v.id.replace(/^fid-/,'').replaceAll('-',' ')),f(v.tokens),f(v.off.perplexity,3),comparedOn(v.off.perplexity,v.on.perplexity,'lower',3),coloredDelta(v.delta_nll,'lower',5),pct(v.top1_agreement_pct)]))
        +note('Both settings used the same fixed text to measure negative log likelihood (NLL). PPL stands for perplexity.'))
      + fold('Fidelity sample and paired interval', () => table(['Metric', 'Result'], [
        ['Matched documents', f(fidelity.matched_docs)],
        ['Scored tokens', f(fidelity.tokens)],
        ['Top-1 agreements', f(fidelity.top1_agreement_count)],
        ['Off top-1 missing from on top-' + f(fidelity.k), f(fidelity.reference_top1_missing_count) + ' (' + pct(fidelity.tail_loss_pct, 4) + ')'],
        ['Change in mean NLL', coloredDelta(fidelity.delta_nll,'lower',6)],
        ['95% paired document interval', ci(fidelity.delta_nll_ci, 6)]
      ]) + note('At each position, the model scores the actual next token given the preceding text. Perplexity is the exponential of token-weighted mean NLL. The interval resamples document pairs 1,000 times.'))
  }

  function evidenceExploration(result) {
    return note('The run stopped after ' + f(result.recorded) + ' recorded requests at ' + f(result.slots) + ' slots. Some requests overlap later tests.')
      + table(['Temperature', 'Observed pairs', 'Scored pairs', 'Correct off', 'Correct on'],
        Object.entries(result.paired_by_temperature).map(([t, row]) =>
          ['T=' + t, f(row.pairs), f(row.scored), f(row.correct.off), comparedOn(row.correct.off,row.correct.on,'higher')]))
      + table(['GLP', 'Normal stops', 'Cutoffs'], ['off', 'on'].map(arm =>
        [arm, f(result.by_arm[arm].ok), f(result.by_arm[arm].length ?? 0)]))
  }

  function evidenceTuning(sweep, fold) {
    const arms = ['off', 'on']
    return note('The sweep selected ' + f(sweep.selected_concurrency)
      + ' slots based on how many tokens per second the engine sustained while refilling slots. Time with slots occupied and the time for a full replay supported that choice.')
      + heading('Fixed 384-token screen')
      + table(['Clients', 'GLP', 'Pooled tok/s', 'Median tok/s', 'Low to high', 'Acceptance', 'Tokens/round'],
        [4, 8, 16, 32].flatMap(width => arms.map(arm => {
          const {throughput, drafter} = sweep.fixed_by_arm_and_concurrency[arm][width]
          const off = arm === 'on' ? sweep.fixed_by_arm_and_concurrency.off[width] : undefined
          return [f(width), arm, comparedOn(off?.throughput.pooled,throughput.pooled,'higher',1),
            comparedOn(off?.throughput.median,throughput.median,'higher',1),
            f(throughput.low, 1) + ' to ' + f(throughput.high, 1),
            comparedOn(off?.drafter.acceptance_pct,drafter.acceptance_pct,'higher',2,pct(drafter.acceptance_pct)),
            comparedOn(off?.drafter.tokens_per_round,drafter.tokens_per_round,'higher',2)]
        })))
      + heading('Natural completions')
      + table(['Clients', 'GLP', 'Wall (s)', 'Tok/s', 'Refill tok/s', 'Req/min', 'Correct', 'Cutoffs', 'Acceptance'],
        [4, 16, 32].flatMap(width => arms.map(arm => {
          const {completion, device} = sweep.natural_by_arm_and_concurrency[arm][width]
          const off = arm === 'on' ? sweep.natural_by_arm_and_concurrency.off[width] : undefined
          const correct = f(completion.correct) + '/' + f(completion.scored)
          const acceptance = 100 * completion.acceptance
          return [f(width), arm, comparedOn(off?.completion.seconds,completion.seconds,'lower',1),
            comparedOn(off?.completion.tokens_per_second,completion.tokens_per_second,'higher',1),
            comparedOn(off?.device.refill_generation_tps,device.refill_generation_tps,'higher',1),
            comparedOn(off?.completion.requests_per_min,completion.requests_per_min,'higher',1),
            comparedOn(off?.completion.correct,completion.correct,'higher',0,correct),
            comparedOn(off && (off.completion.status.length ?? 0),completion.status.length ?? 0,'lower'),
            comparedOn(off && 100 * off.completion.acceptance,acceptance,'higher',2,pct(acceptance))]
        })))
      + fold('Selection replay and forecasts', () => table(['Clients', 'Wall (s)', 'Tok/s', 'Refill tok/s', 'Correct', 'Cutoffs'],
        Object.values(sweep.selection_trials).map(row => [f(row.concurrency), f(row.seconds, 1), f(row.generated_tps, 1),
          f(row.mean_refill_tps, 1), f(row.correct) + '/' + f(row.graded), f(row.cutoffs)]))
        + table(['Projected quality scenario', 'Hours'],
          [['Occupied slots', 'occupied'], ['Refill', 'refill'], ['Short-queue wall time', 'short_queue_wall']]
            .map(([label, key]) => [label, f(sweep.projected_quality_hours.quality_scenario_hours[key], 2)])))
      + fold('Tuning method and interrupted trials', () => evidenceList([
        ...sweep.notes,
        ...sweep.excluded_attempts.map(attempt => attempt.reason + (attempt.replies ? ' Recorded replies before restart ' + f(attempt.replies) + '.' : ''))
      ]))
  }

  function evidenceUsage(usage) {
    const before = usage.recorded_before_repeat
    const repeat = usage.repeat
    const gpu = usage.gpu_before_repeat
    const phases = [
      ['Main run', before.primary],
      ...[['Quality', 'quality'], ['Fidelity', 'fidelity'], ['Recall', 'recall'], ['Controlled speed', 'speed']]
        .map(([label, key]) => [label, before.by_phase[key]]),
      ...[['Main warmup', 'primary_warmup'], ['Early pilot stage', 'early_pilot_stage'],
        ['Standard pilot stage', 'standard_pilot_stage'], ['Sweep', 'sweep']]
        .map(([label, key]) => [label, before.additional[key]]),
      ['Repeat', {n: repeat.recorded, prompt: repeat.usage.prompt, output: repeat.usage.tokens, reasoning: repeat.usage.reasoning, cached: repeat.usage.cached}],
      ['Repeat warmups', {n: repeat.warmups_separate.requests, prompt: repeat.warmups_separate.prompt_tokens, output: repeat.warmups_separate.completion_tokens}]
    ]
    return table(['Recorded scope', 'Requests', 'Prompt', 'Output', 'Reasoning', 'Cached'],
      phases.map(([label, row]) => [label, f(row.n), f(row.prompt), f(row.output), f(row.reasoning ?? null), f(row.cached ?? null)]))
      + note('The rows from Quality through Controlled speed break down the main run. Prompt counts include cached tokens. Output includes reported reasoning. The ' + f(before.primary.no_reasoning_split)
        + ' single-token fidelity requests have no reasoning split. Speculative proposals and agent-chat tokens are excluded. '
        + f(before.duplicate_records_skipped) + ' duplicate response records were skipped before the repeat.')
      + table(['GPU board power scope', 'kWh', 'Cost'], [
        ['All logged periods before repeat', gpu.recorded_gpu_kwh, gpu.recorded_gpu_eur],
        ['Main run', gpu.primary.kwh, gpu.primary.eur],
        ['Main quality, GLP off', gpu.primary_quality_blocks.off.kwh, gpu.primary_quality_blocks.off.eur],
        ['Main quality, GLP on', gpu.primary_quality_blocks.on.kwh, gpu.primary_quality_blocks.on.eur, gpu.primary_quality_blocks.off],
        ['Repeat, including warmup', repeat.gpu.kwh, repeat.gpu.eur]
      ].map(([label, energy, cost, off]) => [label, comparedOn(off?.kwh,energy,'lower',3), comparedOn(off?.eur,cost,'lower',2,'€' + f(cost, 2))]))
      + note('Electricity uses €' + f(usage.total_recorded.eur_per_kwh, 2)
        + '/kWh and sampled GPU board power. Host power, power supply losses and gaps in sampling are excluded.')
  }

  function evidencePower(timeline) {
    const binMs = timeline.bin_seconds * 1000
    const segments = timeline.segments.map(segment => ({
      ...segment, start: Date.parse(segment.start_utc), end: Date.parse(segment.end_utc)
    }))
    const start = segments[0].start
    const end = segments.at(-1).end
    const recordings = segments.map(segment => segment.mean_watts.map((watts, index) => {
      const from = segment.start + index * binMs
      return { label: segment.label, from, to: Math.min(from + binMs, segment.end), watts }
    }))
    const bins = recordings.flat()
    const step = Math.max(50, Math.ceil(Math.max(...bins.map(bin => bin.watts)) / 250) * 50)
    const x = time => 100 * (time - start) / (end - start)
    const y = watts => 100 - watts / step * 20
    const iso = time => new Date(time).toISOString()
    const interval = bin => {
      const from = iso(bin.from)
      const to = iso(bin.to)
      const until = from.slice(0, 10) === to.slice(0, 10) ? to.slice(11, -1) : to.slice(0, -1).replace('T', ' ')
      return from.slice(0, -1).replace('T', ' ') + ' to ' + until + ' UTC'
    }
    const value = bin => bin.label + ', ' + bin.watts + ' W'
    const levels = Array.from({ length: 6 }, (_, index) => index * step)
    const tickMs = 4 * 60 * 60 * 1000
    const ticks = [start]
    for (let time = Math.ceil(start / tickMs) * tickMs; time < end; time += tickMs) {
      if (x(time) > 10 && x(time) < 90) ticks.push(time)
    }
    ticks.push(end)

    const paths = recordings.map(recording => {
      const path = recording.map(({ watts, from, to }, index) => {
        const level = y(watts).toFixed(2)
        return (index ? 'V' + level : 'M' + (10 * x(from)).toFixed(3) + ',' + level)
          + 'H' + (10 * x(to)).toFixed(3)
      }).join('')
      return '<path d="' + path + '"/>'
    }).join('')

    function selectPowerBin(event) {
      const { target } = event
      let index = Number(slider.value)
      if (target === plot && (event.type === 'pointermove' || event.type === 'click')) {
        if (event.type === 'pointermove' && event.pointerType === 'touch') return
        const bounds = plot.getBoundingClientRect()
        const fraction = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width))
        const time = Math.min(end - 1, start + fraction * (end - start))
        index = bins.findIndex(bin => bin.from <= time && time < bin.to)
      } else if (target !== slider || !['input', 'focusin'].includes(event.type)) {
        return
      }

      const bin = bins[index]
      marker.hidden = !bin
      if (!bin) {
        readout.firstElementChild.textContent = 'No recorded power'
        readout.lastElementChild.textContent = ''
        return
      }

      slider.value = index
      slider.setAttribute('aria-valuetext', value(bin) + ', ' + interval(bin))
      marker.style.left = x((bin.from + bin.to) / 2) + '%'
      marker.style.setProperty('--power-dot-y', y(bin.watts) + '%')
      readout.firstElementChild.textContent = value(bin)
      readout.lastElementChild.textContent = interval(bin)
    }

    const chart = document.createElement('div')
    chart.className = 'power-timeline'
    chart.innerHTML = '<div class="power-axis">Mean GPU board power (W)</div>'
      + '<div class="power-chart"><div class="power-y" aria-hidden="true">'
      + levels.map(watts => '<span style="top:' + y(watts) + '%">' + f(watts) + '</span>').join('')
      + '</div><div class="power-plot"><svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">'
      + levels.map(watts => '<line x2="1000" y1="' + y(watts) + '" y2="' + y(watts) + '"/>').join('')
      + paths + '</svg><span class="power-marker" aria-hidden="true" style="left:'
      + x((bins[0].from + bins[0].to) / 2) + '%;--power-dot-y:' + y(bins[0].watts) + '%"></span></div>'
      + '<div class="power-x" aria-hidden="true">'
      + ticks.map(time => '<span style="left:' + x(time) + '%">' + iso(time).slice(11, 16) + '</span>').join('')
      + '</div></div><div class="power-axis power-time">Time (UTC)</div>'
      + '<div class="power-readout"><strong>' + esc(value(bins[0])) + '</strong><span>' + interval(bins[0]) + '</span></div>'
      + '<input type="range" min="0" max="' + (bins.length - 1) + '" value="0" aria-label="Recorded GPU power interval"'
      + ' aria-valuetext="' + esc(value(bins[0]) + ', ' + interval(bins[0])) + '" aria-describedby="power-timeline-note">'
      + '<p class="note" id="power-timeline-note">' + f(timeline.sample_count) + ' samples averaged over '
      + f(timeline.bin_seconds) + '-second intervals, weighted by time. The last interval in each recording may be shorter. '
      + 'Blank intervals have no samples. Hover or tap the plot, or use the slider to inspect recorded intervals.</p>'
    const plot = chart.querySelector('.power-plot')
    const slider = chart.querySelector('input')
    const marker = plot.querySelector('.power-marker')
    const readout = chart.querySelector('.power-readout')
    for (const type of ['pointermove', 'click', 'input', 'focusin']) {
      chart.addEventListener(type, selectPowerBin)
    }
    return chart
  }

  const powerData = D.usage_and_cost.power_timeline
  let powerTimeline

  function queueChart(sweep, state) {
    const natural = state.queueMode === 'natural'
    const label = natural ? 'Completed requests per minute' : 'Pooled output throughput'
    const unit = natural ? 'req/min' : 'tok/s'
    const widths = natural ? [4, 16, 32] : [4, 8, 16, 32]
    const rows = widths.map(n => [String(n), String(n), ...['off', 'on'].map(arm => natural
      ? sweep.natural_by_arm_and_concurrency[arm][n].completion.requests_per_min
      : sweep.fixed_by_arm_and_concurrency[arm][n].throughput.pooled)])
    const top = natural ? 80 : 2000
    const chartState = natural && state.queuePoint === '8' ? {...state, queuePoint:'4'} : state

    return heading('Choosing the queue size', 'Separate tuning pilot')
      + tools(seg(state, 'queueMode', [['natural', 'Natural stops'], ['fixed', 'Fixed 384 tokens']], 'Queue sweep mode'), legend())
      + note(natural
        ? 'Each setting ran the same 128 requests at each queue size. The four-slot queue continued past those requests, which may have affected the last few timings.'
        : 'At each queue size, both settings ran the same 160 prompts with a 384-token cap. The test did not score correctness.')
      + lineChart(rows, chartState, 'queuePoint', {
        label, unit, top, digits:2, xTitle:'Concurrent requests', pointLabel:n => n + ' concurrent requests',
        numericX:true, relative:true, changeDigits:1
      })
  }

  function renderRun(state, fold) {
    const study = D.study
    const usage = D.usage_and_cost
    const total = usage.total_recorded
    const audit = P.quality_audit
    const coverage = audit.coverage
    const exploration = D.exploratory_context
    const early = exploration.early_pilot
    const standard = exploration.standard_pilot
    const repeat = usage.repeat

    return intro('Across 11 hours and 11 minutes of power logging, the GPU used <strong>'+f(total.gpu_kwh,2)+' kWh</strong>, costing <strong>€'+f(total.gpu_eur,2)+'</strong> at €0.28 per kWh. This excludes the rest of the system, power supply losses and gaps between recording periods.')
      + heading('Main run and repeat')
      + intro('The main run took <strong>8h 03m 26s</strong> on 21 December 2026. The quality tests covered 15,396 requests per setting, taking 3h 15m 47s with GLP off and 3h 30m 09s with GLP on. The other tests, warmups and engine changes accounted for the remaining 1h 17m 30s.')
      + intro('Repeating 30% of the quality tests took another <strong>2h 09m 37s</strong>. Earlier pilots and tuning added about 58 minutes of recorded GPU time.')
      + table(['Phase', 'Requests', 'Coverage'], [
        ['Quality and DFlash', f(study.schedule.quality), '18 workloads · 2 temperatures · off and on'],
        ['Next-token prediction', f(study.schedule.fidelity), '9 documents with GLP off and on'],
        ['Long-prompt recall', f(study.schedule.recall), '6 sizes × 3 code placements × 2 cache states × 2 GLP settings'],
        ['Controlled speed', f(study.schedule.speed), f(P.controlled_speed.batches) + ' timed blocks'],
        ['Matched quality repeat', f(repeat.recorded), '2,144 scored + 165 diagnostic per setting and temperature']
      ],'coverage')
      + note('The main run covered '+f(usage.recorded_before_repeat.primary.n)+' measured requests and the repeat covered '+f(repeat.recorded)+'. Another '+f(total.requests - usage.recorded_before_repeat.primary.n - repeat.recorded)+' requests from warmups, pilots and tuning brought the total to '+f(total.requests)+' requests and '+f(total.tokens)+' input and output tokens.')
      + fold('Token usage and electricity by phase', () => evidenceUsage(usage))
      + (powerData?.segments?.some(segment => segment.mean_watts.length)
        ? fold('GPU power timeline', () => powerTimeline ??= evidencePower(powerData)) : '')
      + heading('Protocol and audit')
      + note('The strict quality audit failed because ' + f(coverage.status.invalid)
        + ' MMLU replies were empty. Those replies and cutoffs count as misses. The DFlash analysis excludes ' + f(coverage.excluded_drafter_pairs) + ' pairs with inconsistent counters.')
      + fold('Setup and scoring', () => note('Quality used ' + f(study.primary_quality_concurrency)
        + ' engine slots and 33 client workers with one request queued for refills. Both settings used the same main model, assistant, prompt format and seed '
        + f(study.quality_seed) + ', with matched prompts and a cold prompt cache. The natural quality queue interleaved both temperatures. Context and fixed-length speed used a four-slot engine.')
        + table(['Policy', 'Top-p', 'Top-k'], Object.entries(study.sampling).map(([t, policy]) =>
          ['T=' + t, f(policy.top_p, 2), policy.top_k < 0 ? 'Disabled' : f(policy.top_k)]))
        + note(esc(D.metric_definitions.primary.accuracy) + ' ' + esc(D.metric_definitions.primary.limits)))
      + fold('Workload counts', () => table(['Benchmark', 'Main per arm and policy', 'Repeat per arm and policy'],
        Object.entries(R.sample_counts_by_workload).map(([key, counts]) => [
          taskName(key), f(counts.original), f(counts.sample)
        ])))
      + fold('Audit counts and limitations', () => table(['Arm and policy', 'Normal', 'Cutoffs', 'Invalid', 'Errors'],
        ['off-t0', 'on-t0', 'off-t1', 'on-t1'].map(key => {
          const row = coverage.by_arm_temperature[key]
          const off = key.startsWith('on-') ? coverage.by_arm_temperature['off-' + key.slice(-2)] : undefined
          return [key.slice(0, -3) + ' · T=' + key.slice(-1), comparedOn(off?.ok,row.ok,'higher'),
            comparedOn(off?.length,row.length,'lower'), comparedOn(off?.invalid,row.invalid,'lower'), comparedOn(off?.error,row.error,'lower')]
        }))
        + note(f(coverage.matched_pairs) + ' matched quality pairs. Context and fidelity logged '
          + f(P.context_attempts.attempts) + ' attempts with ' + f(P.context_attempts.failed) + ' failures and '
          + f(P.context_attempts.retried) + ' retries.')
        + evidenceList(audit.limitations))
      + fold('Repeat protocol and status', () => table(['Normal', 'Cutoffs', 'Invalid', 'Warmups'], [
        [f(repeat.status.ok), f(repeat.status.length), f(repeat.status.invalid), f(repeat.warmups_separate.requests)]
      ]) + note(esc(R.review_note)) + evidenceList([
        'The repeat used a fixed 30% selection within each workload, with the original seed and prompts.',
        ...R.limitations
      ]))
      + fold('Power during the 32-slot queue', () => vs(usage.gpu_before_repeat.primary_quality_blocks,[
          ['GPU utilization, %','gpu_pct',2],['Mean power, W','mean_watts',1,'lower'],['Energy, kWh','kwh',3,'lower'],['Wh per request','wh_per_request',4,'lower']
        ]) + note('Each setting served 15,396 requests. Power was sampled every two seconds. The table excludes warmups and engine changes.'))
      + heading('Exploration, pilots and tuning')
      + note('With natural stops, throughput rose from 50.7 to 77.6 requests per minute across both GLP settings as concurrency increased from 4 to 32. Accuracy scores exclude these trials and partial runs.')
      + queueChart(exploration.concurrency_sweep, state)
      + fold('Early exploration', () => evidenceExploration(exploration.early_exploration))
      + fold('Partial four-slot run', () => evidenceExploration(exploration.partial_four_slot))
      + fold('Early pilot', () => note(f(early.paired) + ' request pairs across ' + f(early.distinct_questions)
        + ' questions. Projected main quality time at four slots was ' + f(early.projected_quality_hours, 2) + ' h.')
        + table(['Policy', 'GLP', 'Correct', 'Cutoffs', 'Acceptance', 'Generated/round'],
          [['Both', 'all'], ['T=0', '0'], ['T=1', '1']].flatMap(([label, key]) => ['off', 'on'].map(arm => {
            const get = arm => key === 'all' ? early.by_arm[arm].all : early.by_arm[arm].by_temperature[key]
            const row = get(arm)
            const off = arm === 'on' ? get('off') : undefined
            return [label, arm, comparedOn(off?.correct,row.correct,'higher',0,f(row.correct) + '/' + f(row.quality_n)),
              comparedOn(off && (off.status.length ?? 0),row.status.length ?? 0,'lower'),
              comparedOn(off?.acceptance_pct,row.acceptance_pct,'higher',2,pct(row.acceptance_pct)),
              comparedOn(off?.generated_per_round,row.generated_per_round,'higher',2)]
          })))
        + note('Six cases per workload with both temperatures. The forecast excludes launches, scoring, speed, context and fidelity.'))
      + fold('Standard pilot', () => note(f(standard.measured.paired_requests) + ' request pairs. Projected main quality time at four slots was '
        + f(standard.quality_hours, 2) + ' h. The scheduling scenario with overhead ranged from '
        + f(standard.scenario_hours[0], 2) + ' to ' + f(standard.scenario_hours[1], 2) + ' h.')
        + table(['Policy', 'GLP', 'Usable pairs', 'Acceptance', 'Tokens/round', 'Decode tok/s'],
          Object.entries(standard.measured.by_temperature).flatMap(([t, row]) => ['off', 'on'].map(arm => {
            const value = row[arm], off = arm === 'on' ? row.off : undefined
            return ['T=' + t, arm, f(row.usable_pairs),
              comparedOn(off?.acceptance_pct,value.acceptance_pct,'higher',2,pct(value.acceptance_pct)),
              comparedOn(off?.tokens_per_round,value.tokens_per_round,'higher',2),
              comparedOn(off?.per_stream_decode_tps,value.per_stream_decode_tps,'higher',1)]
          })))
        + note('Each arm had ' + f(standard.measured.status.off.length) + ' cutoffs. The projection weighted observed first-token and decode time by workload. Many pilot groups had one item.'))
      + fold('Concurrency tuning', () => evidenceTuning(exploration.concurrency_sweep, fold))
  }

  const renderers = {
    overview: renderOverview,
    quality: renderQuality,
    speed: renderSpeed,
    dflash: renderDFlash,
    context: renderContext,
    repeat: renderRepeat,
    run: renderRun
  }
  const sections = new Map()
  for (const [id, render] of Object.entries(renderers)) {
    const container = root.querySelector('#' + id + ' .section-results')
    if (!container) return
    sections.set(container, { render, settings: { ...defaults }, bodies: new Map(), expanded: new Set() })
  }

  function sectionMarkup({ render, settings, bodies, expanded }) {
    bodies.clear()
    const fold = (label, body, { id, key = id ?? label } = {}) => {
      bodies.set(key, body)
      return '<details data-fold="' + esc(key) + '"' + (id ? ' data-id="' + esc(id) + '"' : '')
        + (expanded.has(key) ? ' open' : '') + '><summary>' + label + '</summary></details>'
    }
    return render(settings, fold)
  }

  function mountDetail(detail, bodies) {
    if (detail.childElementCount > 1) return
    const inside = document.createElement('div')
    inside.className = 'inside'
    const body = bodies.get(detail.dataset.fold)()
    if (typeof body === 'string') inside.innerHTML = body
    else inside.append(body)
    detail.append(inside)
    for (const child of inside.querySelectorAll('details[data-fold][open]')) mountDetail(child, bodies)
  }

  function renderSection(container) {
    const section = sections.get(container)
    // Keep saved states for disclosures absent from this view, including children of closed parents.
    for (const detail of container.querySelectorAll('details[data-fold]')) {
      const key = detail.dataset.fold
      if (detail.open) section.expanded.add(key)
      else section.expanded.delete(key)
    }
    container.innerHTML = sectionMarkup(section)
    for (const detail of container.querySelectorAll('details[data-fold][open]')) mountDetail(detail, section.bodies)
  }

  const initialSections = Array.from(sections, ([container, section]) => [container, sectionMarkup(section)])
  for (const [container, html] of initialSections) container.innerHTML = html

  root.addEventListener('toggle', event => {
    const detail = event.target
    if (!detail.matches('details[data-fold][open]')) return
    const section = sections.get(detail.closest('.section-results'))
    mountDetail(detail, section.bodies)
  }, true)

  const key = root.querySelector('#key')
  if (key) key.innerHTML = legend()

  function selectLinePoint(event) {
    if (event.type === 'pointerover' && event.pointerType === 'touch') return
    const button = event.target.closest('[data-line-point]')
    if (!button) return
    const container = button.closest('.section-results')
    const {settings} = sections.get(container)
    const {lineKey} = button.closest('[data-line-key]').dataset
    const {linePoint} = button.dataset
    if (settings[lineKey] === linePoint) return
    settings[lineKey] = linePoint
    for (const chart of container.querySelectorAll(`[data-line-key="${lineKey}"]`)) {
      for (const point of chart.querySelectorAll('[data-line-point]')) {
        const selected = point.dataset.linePoint === linePoint
        point.setAttribute('aria-pressed', selected)
        point.tabIndex = selected ? 0 : -1
      }
      for (const readout of chart.querySelectorAll('[data-line-readout]')) {
        readout.hidden = readout.dataset.lineReadout !== linePoint
      }
    }
  }
  for (const type of ['pointerover', 'focusin', 'click']) root.addEventListener(type, selectLinePoint)
  root.addEventListener('keydown', event => {
    const point = event.target.closest('[data-line-point]')
    if (!point) return
    let target
    switch (event.key) {
      case 'ArrowLeft': target = point.previousElementSibling; break
      case 'ArrowRight': target = point.nextElementSibling; break
      case 'Home': target = point.parentElement.firstElementChild; break
      case 'End': target = point.parentElement.lastElementChild; break
      default: return
    }
    event.preventDefault()
    target?.focus()
  })

  root.addEventListener('click', event => {
    const button = event.target.closest('button[data-option]')
    if (!button) return
    const { option, value } = button.dataset
    const container = button.closest('.section-results')
    const settings = sections.get(container)?.settings
    if (!settings || settings[option] === value) return
    settings[option] = value
    if ((option === 'streams' || option === 'draft') && value === '2') settings.t = '1'
    if (settings.t === '0') {
      if (settings.streams === '2') settings.streams = '1'
      if (settings.draft === '2') settings.draft = 'all'
    }

    const before = button.getBoundingClientRect().top
    renderSection(container)
    const replacement = Array.from(container.querySelectorAll('[data-option]')).find(el =>
      el.dataset.option === option && el.dataset.value === value
    )
    if (replacement) {
      replacement.focus({ preventScroll: true })
      const offset = replacement.getBoundingClientRect().top - before
      if (offset) window.scrollBy(0, offset)
    }
  })
})().catch(() => {
  // Keep the static section summaries if the results cannot be loaded or rendered.
})
