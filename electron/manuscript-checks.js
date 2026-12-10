export const HUMAN_AUTHORSHIP_TARGET = 0.8

export function manuscriptCharacterCount(value = '') {
  return String(value).match(/[\u3400-\u4dbf\u4e00-\u9fff]/gu)?.length || 0
}

const AI_MODIFIER_RE = /仿佛|像是|宛如|犹如|好似|一丝|一抹|微微|缓缓|悄然|骤然|猛然|下意识|不由得|不由自主|莫名|微妙|这说明|这意味着|换句话说|说到底|归根结底|顿时|刹那|极为|格外|极其|十分|无比/gu
const BODY_TIC_RE = /瞳孔|嘴角|眉头|喉结|指节|眼神|目光|脸色|神情|神色|嘴唇|呼吸|眼底|眼眸|太阳穴|额角|青筋/gu
const FILLER_BEAT_RE = /(?:手|笔|筷子|杯子|动作|指节|手指)?(?:仍|还)?停在半空|(?:敲键盘的)?声音一下子(?:就)?停了|(?:屋里|诊室|房间|空气|四周|走廊)?(?:瞬间|一下子)?(?:就)?静(?:了)?下来|只有[^。！？]{2,18}(?:嗡嗡|沙沙|嘀嗒|轻响|回荡)|陷入(?:了)?(?:死一般的)?沉默|陷入(?:了)?死一般的寂静|静得落针可闻|空气(?:仿佛|好像)?凝固|微微一怔|嘴角(?:微|一)抽|瞳孔(?:微|骤)缩|指节发白|喉结(?:微微)?滚动/u
const CUE_TRANSITION_RE = /(?:^|[\n。！？…])\s*(?:下一秒[，,。]?|紧接着[，,]?|就在这时[，,]?|与此同时[，,]?|(?:话音|敲门声|声音|笑声)(?:才)?(?:未|没|刚)落[，,]?|半晌[，,]?|几乎没有[^\n，。]{1,10}犹豫)/gu
const CUE_TRANSITION_TEST_RE = /(?:^|[\n。！？…])\s*(?:下一秒[，,。]?|紧接着[，,]?|就在这时[，,]?|与此同时[，,]?|(?:话音|敲门声|声音|笑声)(?:才)?(?:未|没|刚)落[，,]?|半晌[，,]?|几乎没有[^\n，。]{1,10}犹豫)/u
const ADVERB_SPEECH_TAG_RE = /(?:[\u4e00-\u9fff]{2,7}地(?:说道|道|问道|解释道|嘀咕道|追问道|开口道|叹道|笑道|冷笑道|喝道|答道|应道)|似笑非笑地道|面无表情地道|头也不抬地道|维持着[^\n，。]{1,8}道|压低(?:了)?声音[^\n：:]{0,10}[：:]|语气里透着[^\n：:]{1,12}[：:])/gu
const CLICHE_REACTION_RE = /死一般的寂静|落针可闻|大脑[^\n，。]{0,8}宕机|瞬间凝固|神情[^\n，。]{0,5}凝固|手里的[^\n，。]{1,5}一僵|身体瞬间僵住|手一抖|推了推(?:眼镜|老花镜|镜框)|(?:指节|手|手指|动作)(?:仍|还)停在半空|嘴角(?:微|一)抽|额角青筋|眼底闪过(?:一丝|一抹)|心头微(?:微)?一动|莫名生出一股|毫无征兆地|死死(?:盯着|贴在|对望|看着|攥着)|一眨不眨的[^\n，。]{1,6}眼球|如沐春风|令人发指|手脚麻利得像闪电/gu
const TELEGRAPHIC_ACTION_RE = /顿止|急撤|暴起|骤灭|直奔|通体|半毫|当即|硬挣|暗拧|重撞|狠拍|狠刮|直透|直灌|直钻|直往|定定|寸寸|森白|腐腥|反箍|箍死|咬死|骤亮|骤暗|暴涨|冷瞳|分毫|纹丝不动/gu
const WEBNOVEL_COLLOCATION_RE = /虎口发麻|双膝发软|滚出[^\n，。]{0,6}低吼|骨缝里渗|晃成(?:了)?重影|顺着[^\n，。]{1,8}往下滑|歪头栽倒|没了知觉|青黑手指|扁平指骨|惨白齿尖|金属利齿|黑亮金属丝|腥凉黑气|颈侧血管|化(?:成|作)一股[^\n，。]{0,6}黑流|最后一丝黑流|涌出的热血|暗绿锈屑|黄铜残渣|一口气顶在嗓子眼|刺鼻白气|抽搐的右腕|冰凉的金属齿|散了架|黑了干净/gu
const BYSTANDER_RECAP_RE = /(?:往常|按说|平时)[^。！？]{1,28}(?:活人|常人|屋里的人)[^。！？]{1,36}(?:还真没(?:见过|碰见过)|哪见过|头一回|早该吓得)|平时见得(?:多|不少)[^。！？]{1,32}还真没(?:怎么)?见过|吓唬过不少活人[^。！？]{1,36}还真没(?:见过|碰见过)|这么一个[^，。！？]{2,14}又[^，。！？]{2,14}的(?:人|小子|苗子)|都到了这个份上[^。！？]{1,24}没一点害怕/gu
const INDIRECT_SPEECH_SYNOPSIS_RE = /(?:解释|改口|摇头|点头|回答|开口|追问|反问|应声)说(?:自己|这|那|不用|不至于)?|摇(?:了)?摇头[，,]?说(?:这|那|不用|不要)|点(?:了)?点头[，,]?说(?:这|那|行|可以)|(?:如实)?告诉对方|说自己(?:也|稳在|没|不|只是)|问(?:对方|老人|老头|医生|主任|大夫|他|她)[^\n“”，。]{0,6}(?:到底|是不是|能不能|要不要|怎么)|(?:看着[^\n“”，。]{1,4})?问[，,](?:那|这)?(?:他|她|你)?(?:是不是|能不能|要不要|到底)|又问了一遍[，,]?(?:是不是|能不能)?|只说(?:不用|不要|行|可以|没事)/gu
const ESSAY_SYNOPSIS_RE = /如实告诉|打量了对方|告诉对方|一点波澜都没有|生不出怕来|情绪钝一点|受力问题|专门去[^\n，。]{2,10}试了一回|这钱花得实在有点亏|简直是要他的命/gu
const MOTIVE_TAIL_RE = /[，,](?:免得弄丢了白花|他可没打算再挨一回宰|好往外推高价货|还能省下买[^。！？]{1,8}的钱|觉得这钱花得实在有点亏)[^。！？]*。/gu
const SPLIT_QUOTE_SANDWICH_RE = /^“[^”]+”[^“”]{1,38}[，,]“[^”]+”$/u
const HORROR_REVEAL_CLICHE_RE = /那不是[^。！？\n]{1,14}。[\s\S]{0,120}那是一[只个张条团]|爬满(?:了)?[^\n，。]{0,6}血丝|直直顶在|闷闷地响了|沉甸甸的|一下子就没了声/gu
const ATMOS_PEDANTIC_CLICHE_RE = /白得(?:有点|有些)?晃眼|照得发白|照得很清楚|晃着一片白光|混进人流(?:里)?不见了|晚风[^。！？]{0,12}吹过来|带着(?:一)?点潮气|留着(?:一)?点[^，。]{0,5}苦味|返潮起泡|并没有像[^。！？]{1,22}反倒像|细缝越拉越宽|发紫的粗血丝|冰凉的(?:铁皮|镜片)|又哑又低的笑声|又低又哑的笑声|贴着门缝(?:钻|压|往屋里钻)|镜片这边的|要是有灰，胶带贴上去|他肯定不会这时候|根本看不到[^，。]{1,14}，紧贴在|他在心里想[，,]|静静地盯着/gu
const SPATIAL_TOU_RE = /(?:里|外|上|前|后)头/gu
const DEICTIC_NA_CLF_RE = /那[块张片只盏串粒本根辆股枚盒段条扇间]/gu
const FORMAL_PSEUDO_VERNACULAR_RE = /随之|终究|整具|全教|蹿出来|迎面照着/gu
const FORMAL_WRITTEN_LEX_RE = /外侧|内侧|正下方|右下角|左下角|右上角|左上角|轮廓|对视着?|判断彻底|彻底落(?:了)?空|仍牢牢|稳稳扣在|稳稳地?停|牢牢粘在|对准位置|临近高考|临近(?:午夜|傍晚|天亮)|常规检查|提起了?防备|表面早|紧跟着|紧接着|与此同时|独自|纹丝不动|缓慢分开|随后|拿取顺手|密密麻麻/gu
const ACTION_COLON_FILLER_RE = /(?:往椅背上一靠|把(?:钢笔|圆珠笔|笔)往[^，。：:]{1,8}一搁|在纸上点了两下|把桌边的[^，。：:]{1,6}往[^，。：:]{1,6}推了推|盯着他看了两秒[^：:]{0,14})[：:]\s*“/gu
const POST_CLIMAX_EXPLAIN_RE = /(?:先前|刚才|原本|方才)?以为是[^，。！？\n]{1,14}的(?:判断|念头|想法|猜测)[^，。！？\n]{0,8}落(?:了)?空|门栓稳稳扣在槽里|(?:正下方|门板上)[，,]?[^。！？\n]{2,16}仍(?:旧|然)?牢牢粘在[^。！？\n]{1,10}[，,][^。！？\n]{2,16}也还挂在/gu
const COGNITIVE_REVEAL_SCAFFOLD_RE = /本以为[^。！？\n]{1,32}(?:压根|并没有|却没|谁知)|再一看才发觉不对|发觉不对[，,][^。！？\n]{0,26}原来是|我坐了[二三]十年诊[^。！？\n]{0,28}头一个|倒又想起|脚边放着[^。！？\n]{2,24}[，,]倒盯着/gu
const PROCEDURAL_XIAN_RE = /先(?!前|生|祖|人|辈|天|例|锋)/gu
const MODAL_DAO_RE = /倒(?!挂|吊|数|塌|下|水|茶|影|退|贴|角|霉|闭|手|车|腾)/gu
const FAKE_COLLOQUIAL_FILLER_RE = /好歹|八成|顺手|干脆|这才|压根|没准|合着/gu
const OTHER_NAMED_SPEAKER_ACT_RE = /(?:老主任|主任|老头|大爷|大夫|医生|老师傅|老人)(?:[^“”\n]{0,26})(?:说|问|道|划|合上|放回|推|看|盯|笑|叹|摇|点|摆)/u
const LAST_NIGHT_DEIXIS_RE = /昨(?:儿|天)?(?:夜里|晚上|半夜)|昨晚|昨夜/u
const NIGHT_BEFORE_LAST_DEIXIS_RE = /前天(?:夜里|晚上|半夜)|前夜(?:两点|半夜|里)?/u
const TIME_CORRECTION_RE = /不是昨|哪是昨|记错了|是前天|是前夜/u
const PRE_COLON_META_TAG_RE = /(?:端着[^\n，。：:]{1,10}|嘴上还在[^\n，。：:]{1,8}|还在替[^\n，。：:]{1,10}|盘算着[^\n，。：:]{1,10}|满口嫌弃|还嫌弃了一句|口气跟[^\n，。：:]{2,12}没两样|比[^\n，。：:]{1,8}还急)[：:]\s*“/gu
const MICRO_MEASURE_RE = /半寸|半毫|半拍|分毫|两寸|一寸|半分|半尺|九十度|五厘米|两毫米|四毫米/gu
const ONOMATOPOEIA_RE = /咔哒|啪嗒|咔嚓|哐地|啪地|滋滋|哗啦|叮当|啪叽|刺啦/gu
const SIMILE_TEMPLATE_RE = /像[^，。！？\n]{1,14}(?:一样|一般|似的|般)/gu
const HUMAN_DISCOURSE_RE = /倒好|倒是|偏偏|索性|好容易|起先|方才|大概|兴许|怕是|到底|省得|免得|好在|居然|竟然|明明|反倒|总算|随手|险些|果真|哪知道|哪成想|不成|罢了/gu
const STACKED_ATTR_RE = /[\u4e00-\u9fff\d]{4,18}、[\u4e00-\u9fff\d“”‘’]{4,24}的[\u4e00-\u9fff]{1,8}/gu
const LONG_ATTR_RE = /(?<![，。！？；：\n“”了着过把将在往从向])(?:(?![的了在把给让被叫])[\u4e00-\u9fff\d]){16,34}的[\u4e00-\u9fff]{2,6}/gu
const EMOTION_LEAK_RE = /透(?:着|出)(?:一股|一丝|一抹|几分|深深的|毫不掩饰的|居高临下的)|洋溢着|流露出|毫不掩饰的|居高临下的|说实话，|准确地说，|最离谱的是，|不仅[^。！？]{2,24}反而/gu
const MEME_PUNCT_ONLY_RE = /^“[？?.。…！!]{2,6}”$/u
const OPENING_TIME_RE = /(?:傍晚|清晨|午夜|凌晨|上午|下午|晚上|次日)?[零〇一二三四五六七八九十两半\d]{1,3}点(?:差一刻|半|[零〇一二三四五六七八九十\d]{1,2}分)?/u
const OPENING_ORG_RE = /[\u4e00-\u9fff]{2,8}(?:第一人民医院|人民医院|心理科诊室|治安总局|治安局|中学|小学|有限公司|派出所|办公室)/u
const OPENING_BIO_RE = /(?:十八岁|十九岁|二十岁|\d{2}岁|高三|高二|大三|大四)/u

// Deep lexical-glue & action-anatomy density features calibrated against Zhuque vs GPT-6.2 (AUC 0.98-1.00)
const COMMON_100_HAN_SET = new Set([...'的一是不了在人有我他这中大来上个国到说们为子和你地出道也时年得就那要下以生会自着去之过家学对可她里后小么心多天而能好都然没日于起还发成事只作当想看文无开手十用主行方又如前所本见经头面公同三已老从动两长知民样现分将外但身些与高意进把法此实回二理美点月明其种声全工己话儿者向情部正名定女问力机给等几很业最间新什打便'])
const ORAL_GLUE_HAN_SET = new Set([...'的了着呢吧吗啊呀嘛便就才又还也都倒偏却只总好真可那这他我你把给让在是有去来上里外头儿点些个'])
const HARD_ACTION_VERB_RE = /拧|摁|扯|拽|抠|撬|拍|砸|撞|撕|绷|捆|缠|勒|刮|咬|嚼|碾|挤|塞|灌|浇|蹿|钻|坠|陷/gu
const ANATOMY_PART_RE = /指|腕|臂|肩|膝|脚|眼|眉|嘴|喉|颈|皮|肉|骨|筋|胸|背|掌|肘|牙|齿|脑/gu
const BARE_CLASSIFIER_RE = /(?:出|进|开|下|起|上|着)(?:股|层|条|块|道|阵|截|丝|抹|片|团|副|枚|只|根|口)[\u4e00-\u9fff]/gu
const ORAL_FLOW_RE = /就|才|又|还|再|先|好歹|干脆|索性|八成|偏偏|只好|顺手|赶紧|省得|免得|一趟|一回|方才|先前|今儿/gu
const NON_ATTR_DE_RE = /目的|的确|有的|别的|真的|似的/gu

export function computeLexicalNaturalness(text = '') {
  const source = String(text || '')
  const hanChars = source.match(/[\u3400-\u4dbf\u4e00-\u9fff]/gu) || []
  const n = hanChars.length
  if (!n) {
    return {
      chars: 0, unquotedChars: 0, common100Ratio: 0, oralGlueRatio: 0,
      oralFlowPer1k: 0, attrDePer1k: 0, deToFlowRatio: 0,
      formalWrittenHits: 0, formalWrittenPer1k: 0, colonQuotePer1k: 0,
      heShePer1k: 0, pronounPer1k: 0, deComplementPer1k: 0,
      hardVerbPer1k: 0, anatomyPer1k: 0, bareClfHits: 0,
    }
  }
  let c100 = 0
  let glue = 0
  for (const ch of hanChars) {
    if (COMMON_100_HAN_SET.has(ch)) c100++
    if (ORAL_GLUE_HAN_SET.has(ch)) glue++
  }
  const hardVerbs = (source.match(HARD_ACTION_VERB_RE) || []).length
  const anatomyParts = (source.match(ANATOMY_PART_RE) || []).length
  const bareClfHits = (source.match(BARE_CLASSIFIER_RE) || []).length
  const flowHits = (source.match(ORAL_FLOW_RE) || []).length
  const oralFlowPer1k = Number(((flowHits * 1000) / n).toFixed(1))
  const formalWrittenHits = (source.match(FORMAL_WRITTEN_LEX_RE) || []).length
  const formalWrittenPer1k = Number(((formalWrittenHits * 1000) / n).toFixed(1))
  const colonQuoteHits = (source.match(/：“/gu) || []).length
  const colonQuotePer1k = Number(((colonQuoteHits * 1000) / n).toFixed(1))
  const heSheHits = (source.match(/[他她它]/gu) || []).length
  const pronounHits = (source.match(/[我你您咱他她它]/gu) || []).length
  const deComplementHits = (source.match(/得/gu) || []).length
  const unquoted = source.replace(/“[^”]*”/gu, '').replace(NON_ATTR_DE_RE, '')
  const unqHan = (unquoted.match(/[\u3400-\u4dbf\u4e00-\u9fff]/gu) || []).length
  const attrDeHits = (unquoted.match(/[\u3400-\u4dbf\u4e00-\u9fff]的[\u3400-\u4dbf\u4e00-\u9fff]/gu) || []).length
  const attrDePer1k = unqHan >= 20 ? Number(((attrDeHits * 1000) / unqHan).toFixed(1)) : 0
  const deToFlowRatio = Number((attrDePer1k / Math.max(2, oralFlowPer1k)).toFixed(2))
  return {
    chars: n,
    unquotedChars: unqHan,
    common100Ratio: Number((c100 / n).toFixed(3)),
    oralGlueRatio: Number((glue / n).toFixed(3)),
    oralFlowPer1k,
    attrDePer1k,
    deToFlowRatio,
    formalWrittenHits,
    formalWrittenPer1k,
    colonQuotePer1k,
    heShePer1k: Number(((heSheHits * 1000) / n).toFixed(1)),
    pronounPer1k: Number(((pronounHits * 1000) / n).toFixed(1)),
    deComplementPer1k: Number(((deComplementHits * 1000) / n).toFixed(1)),
    hardVerbPer1k: Number(((hardVerbs * 1000) / n).toFixed(1)),
    anatomyPer1k: Number(((anatomyParts * 1000) / n).toFixed(1)),
    bareClfHits,
  }
}

export function scoreParagraphAiSignals(para = '', index = 0, paragraphs = []) {
  const paraChars = manuscriptCharacterCount(para)
  const paraQuotes = para.match(/“[^”]+”/gu) || []
  const longestQuote = paraQuotes.reduce((max, q) => Math.max(max, manuscriptCharacterCount(q)), 0)
  const totalQuoteChars = paraQuotes.reduce((sum, q) => sum + manuscriptCharacterCount(q), 0)
  const hasOpeningDump = index <= 1 && [OPENING_TIME_RE, OPENING_ORG_RE, OPENING_BIO_RE].filter(re => re.test(para)).length >= 2

  const cueHit = CUE_TRANSITION_TEST_RE.test(para)
  const adverbTagHits = (para.match(ADVERB_SPEECH_TAG_RE) || []).length
  const clicheHits = (para.match(CLICHE_REACTION_RE) || []).length
  const telegraphicHits = (para.match(TELEGRAPHIC_ACTION_RE) || []).length
  const collocationHits = (para.match(WEBNOVEL_COLLOCATION_RE) || []).length
  const bystanderRecapHits = (para.match(BYSTANDER_RECAP_RE) || []).length
  const indirectSynopsisHits = (para.match(INDIRECT_SPEECH_SYNOPSIS_RE) || []).length
  const essaySynopsisHits = (para.match(ESSAY_SYNOPSIS_RE) || []).length
  const motiveTailHits = (para.match(MOTIVE_TAIL_RE) || []).length
  const formalHits = (para.match(FORMAL_PSEUDO_VERNACULAR_RE) || []).length
  const formalLexHits = (para.match(FORMAL_WRITTEN_LEX_RE) || []).length
  const postClimaxHits = (para.match(POST_CLIMAX_EXPLAIN_RE) || []).length
  const cognitiveScaffoldHits = (para.match(COGNITIVE_REVEAL_SCAFFOLD_RE) || []).length
  const preColonMetaHits = (para.match(PRE_COLON_META_TAG_RE) || []).length
  const microHits = (para.match(MICRO_MEASURE_RE) || []).length
  const soundHits = (para.match(ONOMATOPOEIA_RE) || []).length
  const simileHits = (para.match(SIMILE_TEMPLATE_RE) || []).length
  const discourseHits = (para.match(HUMAN_DISCOURSE_RE) || []).length
  const stackedAttrHits = (para.match(STACKED_ATTR_RE) || []).length + (para.match(LONG_ATTR_RE) || []).length
  const emotionLeakHits = (para.match(EMOTION_LEAK_RE) || []).length
  const modHits = (para.match(AI_MODIFIER_RE) || []).length
  const ticHits = (para.match(BODY_TIC_RE) || []).length
  const trimmedPara = para.trim()
  const memePunct = MEME_PUNCT_ONLY_RE.test(trimmedPara)
  const isPureQuote = /^“[^”]+”$/u.test(trimmedPara)
  const isSplitQuote = SPLIT_QUOTE_SANDWICH_RE.test(trimmedPara)
  const shortStageBeat = !paraQuotes.length && !memePunct && paraChars > 0 && paraChars <= 24
  const horrorRevealHits = (para.match(HORROR_REVEAL_CLICHE_RE) || []).length
  const atmosPedanticHits = (para.match(ATMOS_PEDANTIC_CLICHE_RE) || []).length
  const touHits = (para.match(SPATIAL_TOU_RE) || []).length
  const naClfHits = (para.match(DEICTIC_NA_CLF_RE) || []).length
  const lex = paraChars >= 45 ? computeLexicalNaturalness(para) : null
  const denseActionCamera = Boolean(
    lex && paraChars >= 55
    && (lex.hardVerbPer1k >= 16 || lex.anatomyPer1k >= 42 || lex.bareClfHits >= 2)
    && (lex.common100Ratio < 0.42 || lex.oralGlueRatio < 0.21),
  )
  const paraSents = para.split(/[。！？…]+/u).map(s => s.trim()).filter(s => manuscriptCharacterCount(s) >= 2)
  const paraCommasPerSent = paraSents.length ? (para.match(/，/gu)?.length || 0) / paraSents.length : 0
  const paraAvgSent = paraSents.length ? paraSents.reduce((a, s) => a + manuscriptCharacterCount(s), 0) / paraSents.length : 0
  // Multi-clause synthetic-compound written narration (paraAvgSent >= 27.5, oralGlue < 0.205, oralFlow < 28) pushes Zhuque AIGC to ~0.55-0.58.
  const lowOralGlueNarration = Boolean(
    !paraQuotes.length && lex && paraChars >= 54 && paraAvgSent >= 27.5 && !denseActionCamera
    && lex.oralGlueRatio < 0.205
    && lex.common100Ratio < 0.445
    && lex.oralFlowPer1k < 28,
  )
  // Left-branching "Adj/Clause + 的 + Noun" stuffing with low serial-verb oral flow ("就/才/又/还/再/先") pushes Zhuque AIGC to 0.55-0.70.
  const attrDeHeavyLowFlow = Boolean(
    !paraQuotes.length && lex && paraChars >= 58 && !denseActionCamera && !lowOralGlueNarration
    && ((lex.attrDePer1k >= 38 && lex.oralFlowPer1k < 26) || (lex.attrDePer1k >= 44 && lex.deToFlowRatio >= 1.45)),
  )
  const prevHasQuote = index > 0 && /“[^”]+”/u.test(paragraphs[index - 1] || '')
  const nextHasQuote = index + 1 < paragraphs.length && /“[^”]+”/u.test(paragraphs[index + 1] || '')
  const fillerBeat = (prevHasQuote && nextHasQuote && !paraQuotes.length && paraChars <= 34 && FILLER_BEAT_RE.test(para))
    || (!paraQuotes.length && paraChars <= 42 && FILLER_BEAT_RE.test(para) && clicheHits > 0)

  const commaHeavy = paraSents.length >= 2 && paraCommasPerSent >= 3.3 && paraAvgSent >= 48 && discourseHits === 0 && !paraQuotes.length
  // Choppy telegraphic period bursts: 3+ short declarative periods without quotes or discourse flow
  const staccatoChoppy = !paraQuotes.length && paraSents.length >= 3 && paraAvgSent <= 14.5 && paraCommasPerSent <= 0.8 && discourseHits === 0 && (telegraphicHits > 0 || (para.match(/了/gu) || []).length <= 1)

  let risk = 0
  if (hasOpeningDump) risk += 3
  if (longestQuote >= 62 || (totalQuoteChars >= 72 && paraQuotes.length <= 2)) risk += 2.6
  if (clicheHits) risk += clicheHits * 2.2
  if (cueHit) risk += 2.2
  if (adverbTagHits) risk += adverbTagHits * 1.8
  if (fillerBeat) risk += 2.0
  if (stackedAttrHits) risk += stackedAttrHits * 1.8
  if (emotionLeakHits) risk += emotionLeakHits * 1.5
  if (telegraphicHits) risk += telegraphicHits * 1.35
  if (collocationHits) risk += collocationHits * 1.45
  if (bystanderRecapHits) risk += bystanderRecapHits * 1.85
  if (indirectSynopsisHits) risk += indirectSynopsisHits * 1.55
  if (essaySynopsisHits) risk += essaySynopsisHits * 0.95
  if (motiveTailHits) risk += motiveTailHits * 1.05
  if (horrorRevealHits) risk += horrorRevealHits * 1.15
  if (atmosPedanticHits) risk += atmosPedanticHits * 1.15
  const hasDeicticStuffing = !paraQuotes.length && (touHits >= 3 || naClfHits >= 3 || (touHits >= 2 && naClfHits >= 2))
  if (hasDeicticStuffing) risk += (Math.max(0, touHits - 1) + Math.max(0, naClfHits - 1)) * 0.65
  if (formalHits) risk += formalHits * 0.9
  if (formalLexHits >= 3) risk += (formalLexHits - 1) * 0.65
  if (postClimaxHits) risk += postClimaxHits * 1.65
  if (cognitiveScaffoldHits) risk += cognitiveScaffoldHits * 1.85
  if (preColonMetaHits) risk += preColonMetaHits * 1.6
  if (microHits >= 2) risk += (microHits - 1) * 1.1
  else if (microHits === 1 && (telegraphicHits >= 1 || horrorRevealHits >= 1)) risk += 0.7
  if (soundHits >= 2) risk += soundHits * 0.9
  else if (soundHits === 1 && (telegraphicHits >= 1 || staccatoChoppy)) risk += 0.5
  if (simileHits) risk += simileHits * 0.9
  if (staccatoChoppy) risk += 1.4
  if (modHits >= 2 || (modHits >= 1 && ticHits >= 2)) risk += 1.8
  else if (modHits === 1 && ticHits === 1) risk += 0.9
  if (commaHeavy) risk += 1.4
  if (memePunct) risk += 1.4
  if (lowOralGlueNarration) risk += 1.75
  if (attrDeHeavyLowFlow) risk += 1.65
  // Natural colloquial discourse markers soften borderline mechanical feel (except when synopsis/motive/stuffing/low-glue flags hit)
  if (
    discourseHits > 0
    && clicheHits === 0
    && telegraphicHits <= 1
    && indirectSynopsisHits === 0
    && essaySynopsisHits === 0
    && motiveTailHits === 0
    && postClimaxHits === 0
    && cognitiveScaffoldHits === 0
    && formalLexHits < 3
    && horrorRevealHits === 0
    && atmosPedanticHits === 0
    && !hasDeicticStuffing
    && !lowOralGlueNarration
    && !attrDeHeavyLowFlow
  ) {
    risk = Math.max(0, risk - discourseHits * 0.6)
  }

  let hotspot = null
  if (hasOpeningDump) {
    hotspot = {
      kind: 'opening-info-dump',
      severity: 3,
      paragraphIndex: index,
      paragraph: para,
      reason: '开篇前两段集中报时刻、全称机构或人物年龄身份，有明显的“按提纲报户口”感。',
      instruction: '保留眼前动作与核心事实，删掉不必当下全盘托出的精确时刻、机构全称或户口本式罗列，改由对话或手头动作顺带显露。',
    }
  } else if (longestQuote >= 62 || (totalQuoteChars >= 72 && paraQuotes.length <= 2)) {
    hotspot = {
      kind: 'long-monologue-dialogue',
      severity: 3,
      paragraphIndex: index,
      paragraph: para,
      reason: `单段对白长达 ${Math.max(longestQuote, totalQuoteChars)} 字，呈“演讲/技术举例”腔，缺乏真人对话的打断与留白。`,
      instruction: '把超长独白拆成两轮自然来回的口语对话（每句 12–45 字，保留完整口语虚词与语气词，不要切成干巴巴的八字电报问答），中间让对手顺嘴插一句反问。',
    }
  } else if (clicheHits > 0 || cueHit) {
    hotspot = {
      kind: cueHit && !clicheHits ? 'cue-transition-cliche' : 'cliche-body-emotion',
      severity: 3,
      paragraphIndex: index,
      paragraph: para,
      reason: '使用了网文 AI 高频转场词（如“下一秒/紧接着/毫无征兆”）或生理震惊套话（如“瞬间凝固/死一般的寂静/嘴角微抽/眼底闪过一丝/手一僵”）。',
      instruction: '彻底删掉转场发令枪词与生理宕机套话，参考 GPT 白描写法，直接写物件状态变化、手头具体动作或人物算账的实在念头。',
    }
  } else if (fillerBeat) {
    hotspot = {
      kind: 'dialogue-filler-beat',
      severity: 2,
      paragraphIndex: index,
      paragraph: para,
      reason: '夹在对白之间的短过渡段使用了典型 AI 停顿/环境静默套句。',
      instruction: '删去机械停顿或环境静默套句，改写为能推动现场的具体微行动、物件触碰或直接让下一句对白自然衔接。',
    }
  } else if (adverbTagHits > 0 || emotionLeakHits > 0) {
    hotspot = {
      kind: 'adverb-speech-or-emotion-summary',
      severity: 2,
      paragraphIndex: index,
      paragraph: para,
      reason: '使用“××地道：/语气里透着…/似笑非笑/毫不掩饰”等副词引语或抽象情绪外露总结。',
      instruction: '去掉“××地道”与“透着一股/洋溢着/毫不掩饰”等修饰，改用人物手头正在干的具体动作带出话，演完即止。',
    }
  } else if (stackedAttrHits > 0) {
    hotspot = {
      kind: 'stacked-attributive-syntax',
      severity: 2,
      paragraphIndex: index,
      paragraph: para,
      reason: '存在“A、B的C”并列长定语套娃或过长前置定语包裹名词，书面翻译腔明显。',
      instruction: '先叫出人或物件，再拆成短主谓分句顺着写特征与动作，不把多层修饰堵在“的”字前面。',
    }
  } else if (bystanderRecapHits > 0) {
    hotspot = {
      kind: 'bystander-shock-recap',
      severity: 3,
      paragraphIndex: index,
      paragraph: para,
      reason: '切换旁观/反派视角时使用了网文 AI 典型的“往常活人早吓哭了，还真没见过…”反差套话、前文动作清单复盘或“这么一个A又B的人”大纲人设总结，极易在朱雀中被单段标为疑似 AI。',
      instruction: '彻底删掉“往常碰上的活人多半…还真没见过…”对比套话、对刚发生动作的1-2-3复盘以及“这么一个不怕死又…”的人设总结句；只写对方当下观察到的一个具体反常细节（如对方呼吸还挺稳、眼神还在瞄零件）并直接做出下一步反应。',
    }
  } else if (indirectSynopsisHits > 0) {
    hotspot = {
      kind: 'indirect-speech-synopsis',
      severity: 3,
      paragraphIndex: index,
      paragraph: para,
      reason: '把本该当场你来我往的对手戏台词压成了“解释说自己…/摇头说…/问是不是…/只说不用/告诉对方”这类间接引语转述梗概，极易在朱雀中被整段判为大纲扩写疑似 AI。',
      instruction: '把间接转述拆回带引号（“……”）的现场直接对白交锋（可用双换行 \\n\\n 拆成 2–5 个短促来回段落，说带代词与语气词的日常活话），把“老人/对方/如实告诉/受力问题”换成贴合人物身份的口语词（如“老头”）和具体零件手艺细节，删掉段尾“免得白花钱/实在有点亏/省下买…的钱”等重复解释动机的尾句。',
    }
  } else if (cognitiveScaffoldHits > 0) {
    hotspot = {
      kind: 'cognitive-reveal-scaffolding',
      severity: 2,
      paragraphIndex: index,
      paragraph: para,
      reason: '在转折或惊悚揭晓处使用了“他本以为…可压根没…倒像…他再一看才发觉不对…原来是…”式阅读理解解释套壳、老套捧哏（“我坐了三十年诊…头一个”）或无转折乱塞“倒盯着/倒又想起”伪口语词。',
      instruction: '彻底删掉“他本以为…可那东西压根没…他再一看才发觉不对…原来是…”等认知过渡解释（以及“坐了三十年诊…头一个”套话和错位的“倒”字），在异象发生处果断分段直切感官画面本身，演完即止。',
    }
  } else if (postClimaxHits > 0) {
    hotspot = {
      kind: 'post-climax-explanation-or-inventory',
      severity: 2,
      paragraphIndex: index,
      paragraph: para,
      reason: '在惊悚或包袱翻出后追加了“先前以为是X的判断彻底落了空”式事后总结句，或逐件罗列“防盗门仍关着、门栓稳稳扣着、某物仍牢牢粘在铁皮上”的静态道具清单（违反 E03/E04 且书面词骤增）。',
      instruction: '彻底删掉“先前以为是…的判断彻底落了空”这类替读者做阅读理解的解释句，并删掉重复确认前文已贴牢/锁好道具的“门栓稳稳扣在槽里…某物仍牢牢粘在铁皮上”清单句；只保留主角当下最干净的一个反应或隔门盯着看的定格动作（注意保留章末必需的核心结局动作）。',
    }
  } else if (essaySynopsisHits > 0 || motiveTailHits > 0) {
    hotspot = {
      kind: 'essay-motive-explanation',
      severity: 2,
      paragraphIndex: index,
      paragraph: para,
      reason: '使用了“如实告诉/打量了对方/一点波澜都没有/受力问题/实在有点亏”等作文式概括词，或在动作已显出算计后又补一句解释动机的尾句（E03）。',
      instruction: '删去“免得弄丢白花…/还能省下…/实在有点亏/没打算再挨宰”等心理动机总结句（动作演完即止），把空泛抽象词换成具体物件零件或实在触感，旁白称谓贴合视角人物日常口语（如叫“老头”不用书面“老人/对方”）。',
    }
  } else if (horrorRevealHits > 0 || atmosPedanticHits > 0 || hasDeicticStuffing) {
    hotspot = {
      kind: horrorRevealHits > 0
        ? 'horror-reveal-cliche'
        : atmosPedanticHits > 0
          ? 'atmospheric-or-pedantic-padding'
          : 'deictic-locative-stuffing',
      severity: 2,
      paragraphIndex: index,
      paragraph: para,
      reason: horrorRevealHits > 0
        ? '使用了“那不是X……那是一只Y/爬满了暗红的血丝/直直顶在/闷闷地响了/沉甸甸的”等大模型悬疑揭晓套句。'
        : atmosPedanticHits > 0
          ? '出现了大模型惯用的景物氛围套写（如“白灯照得发白/晚风带着潮气/混进人流/药苦味/返潮起泡/冰凉的铁皮/又哑又低的笑声/并没有像…反倒像”）或替读者解释生活常识的补白句。'
          : `单段密集堆砌“里头/外头/前头/后头”（${touHits} 处）或“那块/那片/那只/那串”（${naClfHits} 处），呈刻意仿口语与指示词过密特征。`,
      instruction: atmosPedanticHits > 0 && horrorRevealHits === 0
        ? '删去环境光影/晚风潮气/药苦味渲染套话、“并没有像…反倒像…”对比句壳与解释常识的多余句子，改用普通日常动词加趋向/结果补语平实推进动作。'
        : '去掉“那不是…那是一只…/爬满了…血丝/直直顶在/沉甸甸”等悬疑套壳与“一寸/半寸”微距词；把密集的“里头/外头/后头/前头”改回自然简省的“里/外/后/前”，已出场物件直接称呼名称（如“铜扣/钥匙/黑块”），不连用“那块/那片/那只/那串”。',
    }
  } else if (collocationHits > 0 || preColonMetaHits > 0 || formalHits >= 2) {
    hotspot = {
      kind: 'webnovel-trope-collocation',
      severity: 2,
      paragraphIndex: index,
      paragraph: para,
      reason: '包含网文大模型高频熟语共现块（如“虎口发麻/双膝发软/金属利齿/腥凉黑气/颈侧血管/没了知觉”）、书面连接词或冒号前给台词贴态度说明书。',
      instruction: '打碎四字/双字网文特效熟语，降维成普通人干活过日子的平实口语体验；删掉冒号前的态度解释标签，直接接台词或插半句极简手上动作。',
    }
  } else if (telegraphicHits >= 2 || (telegraphicHits >= 1 && (soundHits >= 1 || simileHits >= 1 || microHits >= 1)) || staccatoChoppy) {
    hotspot = {
      kind: 'telegraphic-action-script',
      severity: 2,
      paragraphIndex: index,
      paragraph: para,
      reason: '段落呈 Gemini“动作分镜电报体”（密集使用“顿止/急撤/暴起/直奔/当即/半寸/半毫/咔哒/像…一样”及连珠短句号），缺乏真人顺气口语感，易被朱雀判为疑似 AI。',
      instruction: '参考 GPT 叙事语感，把压缩双字动词、拟声词和连珠短句合并改写为松弛自然的口语化连贯句（多用逗号顺气、带上“了/着/倒/索性/省得”及人物当下算盘）。',
    }
  } else if (modHits >= 2 || (modHits >= 1 && ticHits >= 2)) {
    hotspot = {
      kind: 'dense-ai-modifiers',
      severity: 2,
      paragraphIndex: index,
      paragraph: para,
      reason: `单段堆叠 ${modHits} 处 AI 高频修饰词与 ${ticHits} 处生理微反应词。`,
      instruction: '去掉“仿佛/一丝/一抹/微微/缓缓/下意识/不由得/格外/极为”等虚饰与重复神态描写，改用具体的动作、声音或物件状态白描。',
    }
  } else if (denseActionCamera) {
    hotspot = {
      kind: 'dense-action-anatomy-camera',
      severity: 2,
      paragraphIndex: index,
      paragraph: para,
      reason: `段落呈大模型“身体局部特写+硬动作堆砌”低虚词密度腔（常用百字占比 ${(lex.common100Ratio * 100).toFixed(0)}%，口语虚词占比 ${(lex.oralGlueRatio * 100).toFixed(0)}%，硬动作/解剖词偏密），在朱雀中极易整段判为疑似 AI。`,
      instruction: '改从“他/林昼”等人物主语起句，概述肢体接触，删掉指腹/指甲/小臂/掌心等解剖特写及“拧/摁/抠/撬/撕/绷”硬动作链，补足完整口语虚词（的/了/就/才/又/还/把/一）与人物“起先以为…后来发觉…”的日常盘算。',
    }
  } else if (lowOralGlueNarration) {
    hotspot = {
      kind: 'compressed-written-narration',
      severity: 2,
      paragraphIndex: index,
      paragraph: para,
      reason: `纯叙事段口语顺承粘合度过低（口语虚词仅 ${(lex.oralGlueRatio * 100).toFixed(0)}%，常用百字 ${(lex.common100Ratio * 100).toFixed(0)}%，顺承词仅 ${lex.oralFlowPer1k}‰），堆叠了“擦净/贴实/压紧边沿/折成方块/内侧正下方”类省虚词书面合成词，易将朱雀 AIGC 推过 0.50 临界线。`,
      instruction: '把省虚词的书面双字合成词化开为普通动词加自然趋向/结果补语的家常白话（如把“擦净防盗门内侧猫眼正下方的灰，把底座贴实，压紧边沿”化为“拿抹布抹掉防盗门猫眼底下的灰，把底座按上去缠了几道胶带，顺着边角压平”），保留日常“的/了/着/得”，不套用“先…再…这才…”机械工序句。',
    }
  } else if (attrDeHeavyLowFlow) {
    hotspot = {
      kind: 'attributive-de-heavy-low-flow',
      severity: 2,
      paragraphIndex: index,
      paragraph: para,
      reason: `纯叙事段堆叠过多“X的Y”静态前置定语且缺少自然谓语推进（定语“的”高达 ${lex.attrDePer1k}‰，顺承词仅 ${lex.oralFlowPer1k}‰，定语/顺承比 ${lex.deToFlowRatio} > 0.90），呈典型大模型左分支修饰翻译腔。`,
      instruction: '砍掉名词前多余的“X的Y”修饰贴纸，改用简短主语加具体动作与结果补语顺着往下写（如把“桌边喝空的口服液瓶子还没收，以前买来的塑料粘钩老掉”改为“桌边那支口服液刚喝空还没收，以前买过一回塑料粘钩，贴上没两天就掉了”），不要硬塞“八成/好歹/顺手”口头禅。',
    }
  } else if (memePunct) {
    const mergedPara = index + 1 < paragraphs.length
      ? `${para}\n\n${paragraphs[index + 1]}`
      : (index > 0 ? `${paragraphs[index - 1]}\n\n${para}` : para)
    hotspot = {
      kind: 'meme-punctuation-line',
      severity: 2,
      paragraphIndex: index,
      paragraph: mergedPara,
      reason: '独立成行的“……”或“？？”纯标点停顿段属于网文 AI 高频水段特征，极易拉高朱雀疑似 AI 风险。',
      instruction: '在 deaiRewrites 的 original 中连同此相邻段一并复制（保留双换行 \\n\\n），删去独立纯标点行，把卡壳反应自然揉进相邻段的具体动作或观察里。',
    }
  } else if (commaHeavy) {
    hotspot = {
      kind: 'comma-heavy-syntax',
      severity: 1,
      paragraphIndex: index,
      paragraph: para,
      reason: `句均逗号达 ${paraCommasPerSent.toFixed(1)} 个、句均 ${paraAvgSent.toFixed(0)} 字，句式过齐偏书面。`,
      instruction: '把一逗到底的长复句理顺为长短自然交替的口语讲述句，删去不必要的连接词和重复解释。',
    }
  }

  return {
    risk,
    paraChars,
    memePunct,
    isPureQuote,
    isSplitQuote,
    hasQuote: paraQuotes.length > 0,
    shortStageBeat,
    touHits,
    naClfHits,
    telegraphicHits,
    soundHits,
    simileHits,
    discourseHits,
    indirectSynopsisHits,
    sentCount: paraSents.length,
    hotspot,
  }
}

// Deterministic local scanner that flags high-probability AI prose patterns
// and estimates Zhuque-aligned segment human authorship ratio.
export function analyzeProseFingerprints(text = '') {
  const source = String(text || '')
  const paragraphs = source.split(/\n+/).map(p => p.trim()).filter(Boolean)
  const chars = manuscriptCharacterCount(source)
  const sentences = source.split(/[。！？…]+/u).map(s => s.trim()).filter(s => manuscriptCharacterCount(s) >= 2)
  const sentLens = sentences.map(s => manuscriptCharacterCount(s))
  const avgSent = sentLens.length ? sentLens.reduce((a, b) => a + b, 0) / sentLens.length : 0
  const sdSent = sentLens.length ? Math.sqrt(sentLens.reduce((a, b) => a + (b - avgSent) ** 2, 0) / sentLens.length) : 0
  const commasPerSent = sentences.length ? (source.match(/，/gu)?.length || 0) / sentences.length : 0
  const quotes = source.match(/“[^”]+”/gu) || []
  const avgQuoteLen = quotes.length ? quotes.reduce((a, q) => a + manuscriptCharacterCount(q), 0) / quotes.length : 0
  const aiModCount = (source.match(AI_MODIFIER_RE) || []).length
  const bodyTicCount = (source.match(BODY_TIC_RE) || []).length
  const clicheCount = (source.match(CLICHE_REACTION_RE) || []).length
  const adverbDaoCount = (source.match(ADVERB_SPEECH_TAG_RE) || []).length
  const cueCount = (source.match(CUE_TRANSITION_RE) || []).length
  const stackedAttrCount = (source.match(STACKED_ATTR_RE) || []).length + (source.match(LONG_ATTR_RE) || []).length
  const per1k = n => Number((n * 1000 / Math.max(1, chars)).toFixed(2))
  const chapterLex = computeLexicalNaturalness(source)
  const pureNarrSource = paragraphs.filter(p => !/“[^”]+”/u.test(p)).join('\n')
  const narrLex = pureNarrSource ? computeLexicalNaturalness(pureNarrSource) : chapterLex

  const scoredParagraphs = paragraphs.map((para, i) => scoreParagraphAiSignals(para, i, paragraphs))

  // Detect cross-paragraph repetition of fixed cognitive/reversal frames (e.g. repeating "起先…谁知道…心想…" >= 3 times)
  const frameTrackers = [
    { label: '起先', re: /起先/u, minHits: 3 },
    { label: '谁知道', re: /谁知道|哪知道/u, minHits: 3 },
    { label: '心想', re: /心想|心里想/u, minHits: 3 },
    { label: '黑漆漆', re: /黑漆漆|黑颜色的/u, minHits: 3 },
    { label: '老人', re: /老人/u, minHits: 6 },
    { label: '把…给…', re: /把[^，。！？\n“”]{1,14}给/gu, minHits: 6 },
    { label: '怎么算都', re: /怎么算都/gu, minHits: 2 },
    { label: '不划算/划不来', re: /不划算|划不来/gu, minHits: 3 },
  ]
  for (const tracker of frameTrackers) {
    const hitIndices = []
    let totalTrackerHits = 0
    paragraphs.forEach((p, idx) => {
      const m = tracker.re.global ? (p.match(tracker.re) || []) : (tracker.re.test(p) ? [1] : [])
      if (m.length) {
        hitIndices.push(idx)
        totalTrackerHits += m.length
      }
    })
    if (totalTrackerHits >= tracker.minHits) {
      const skipKeep = tracker.label === '把…给…' ? 2 : 1
      for (const idx of hitIndices.slice(skipKeep)) {
        const item = scoredParagraphs[idx]
        item.risk += (tracker.label === '老人' || tracker.label === '把…给…') ? 0.55 : 1.1
        if (!item.hotspot) {
          const isCatchphrase = tracker.label === '怎么算都' || tracker.label === '不划算/划不来'
          item.hotspot = {
            kind: 'repeated-discourse-template',
            severity: 2,
            paragraphIndex: idx,
            paragraph: paragraphs[idx],
            reason: tracker.label === '老人'
              ? `全章重复使用书面泛称“老人”达 ${totalTrackerHits} 次，偏离视角人物日常口语腔。`
              : tracker.label === '把…给…'
                ? `全章重复套用“把……给……”句式达 ${totalTrackerHits} 次，口语虚字略显单一机械。`
                : isCatchphrase
                  ? `全章跨场重复套用“${tracker.label}”算账口头禅达 ${totalTrackerHits} 次，既损伤人物语言鲜活度，又呈分场提示词复读痕迹。`
                  : `全章重复使用“${tracker.label}”认知转折句架达 ${totalTrackerHits} 次，跨段句式自相似过高。`,
            instruction: tracker.label === '老人'
              ? '按视角人物口语身份改称“老头/这老头/那老头”或直接用“他”承接，去掉作文式“老人/对方”泛称。'
              : tracker.label === '把…给…'
                ? '全章保留 2–3 处最顺口的“把…给…”即可，其余去掉多余的“给”字（如“把刚写的那行划掉了”“把工具箱合上了”），改靠自然的“的/了/着/就/才/又/还/倒”顺气。'
                : isCatchphrase
                  ? '全章最多保留 1 处“怎么算都…/不划算”，本段删去该句套壳，直接落到具体工时或物件价值上（例如“住三天顶拆一周废电机，这床位哪住得起”“白捡块厚黄铜，卖废品也能换两三块”），让每场的精明算盘各有鲜活说法。'
                  : '删掉显式的“起先以为/谁知道/心想”套壳词，改用自由间接引语直接顺着叙述眼下的盘算与变化，不复读相同句架。',
          }
        }
      }
    }
  }

  // Detect cross-turn / adjacent-paragraph temporal deixis mismatch (e.g. asking "昨儿夜里" and answering "前夜两点" without correction)
  for (let i = 0; i < paragraphs.length - 1; i++) {
    const pA = paragraphs[i]
    if (TIME_CORRECTION_RE.test(pA)) continue
    const aLast = LAST_NIGHT_DEIXIS_RE.test(pA) && !NIGHT_BEFORE_LAST_DEIXIS_RE.test(pA)
    const aBeforeLast = NIGHT_BEFORE_LAST_DEIXIS_RE.test(pA) && !LAST_NIGHT_DEIXIS_RE.test(pA)
    if (!aLast && !aBeforeLast) continue
    for (let j = i + 1; j <= Math.min(paragraphs.length - 1, i + 2); j++) {
      const pB = paragraphs[j]
      if (TIME_CORRECTION_RE.test(pB)) break
      const bLast = LAST_NIGHT_DEIXIS_RE.test(pB) && !NIGHT_BEFORE_LAST_DEIXIS_RE.test(pB)
      const bBeforeLast = NIGHT_BEFORE_LAST_DEIXIS_RE.test(pB) && !LAST_NIGHT_DEIXIS_RE.test(pB)
      if ((aLast && bBeforeLast) || (aBeforeLast && bLast)) {
        const item = scoredParagraphs[i]
        item.risk += 1.25
        if (!item.hotspot) {
          item.hotspot = {
            kind: 'temporal-deixis-mismatch',
            severity: 2,
            paragraphIndex: i,
            paragraph: j === i + 1 ? `${pA}\n\n${pB}` : pA,
            reason: '相邻对话或叙述的时间指代前后打架（一处说“昨儿夜里/昨晚”，紧接着另一处答“前夜/前天夜里”且无纠错说明），存在明显时间词错位穿帮。',
            instruction: '在 deaiRewrites 的 original 中原样复制此段落（若含双换行 \\n\\n 则一并复制），将两处时间词统一为全章一致的时间锚点（如统一用“前天夜里/前夜”或统一用“昨晚/昨夜”）。',
          }
        }
        break
      }
    }
  }

  const indirectSynopsisCount = scoredParagraphs.reduce((sum, item) => sum + (item.indirectSynopsisHits || 0), 0)
  const splitQuoteIndices = []
  const shortStageIndices = []
  const bareQuoteRunThirdPlusIndices = []
  let allQuoteCount = 0
  let pureQuoteCount = 0
  let curPureQuoteRun = 0
  let maxPureQuoteRun = 0
  let touTotal = 0
  let naClfTotal = 0
  scoredParagraphs.forEach((item, idx) => {
    if (item.hasQuote) allQuoteCount++
    if (item.isPureQuote) {
      pureQuoteCount++
      curPureQuoteRun++
      if (curPureQuoteRun > maxPureQuoteRun) maxPureQuoteRun = curPureQuoteRun
      if (curPureQuoteRun >= 3) bareQuoteRunThirdPlusIndices.push({ idx, run: curPureQuoteRun })
    } else {
      curPureQuoteRun = 0
    }
    if (item.isSplitQuote) splitQuoteIndices.push(idx)
    if (item.shortStageBeat) shortStageIndices.push(idx)
    touTotal += item.touHits || 0
    naClfTotal += item.naClfHits || 0
  })
  const splitQuoteRatio = allQuoteCount > 0 ? splitQuoteIndices.length / allQuoteCount : 0
  const pureQuoteRatio = allQuoteCount > 0 ? pureQuoteCount / allQuoteCount : 0
  const touPer1k = per1k(touTotal)
  const naClfPer1k = per1k(naClfTotal)

  // Detect Gemini's mechanical “前半句，”角色动作/说，“后半句” split-quote sandwich monotony
  if (splitQuoteIndices.length >= 4 && (splitQuoteRatio >= 0.32 || (allQuoteCount >= 8 && pureQuoteRatio < 0.18))) {
    let tagged = 0
    for (const idx of splitQuoteIndices.slice(2)) {
      const item = scoredParagraphs[idx]
      item.risk += 1.25
      if (!item.hotspot && tagged < 6) {
        tagged++
        item.hotspot = {
          kind: 'split-quote-sandwich-monotony',
          severity: 2,
          paragraphIndex: idx,
          paragraph: paragraphs[idx],
          reason: `全章高频套用“‘前半句，’角色动作/说，‘后半句’”夹心台词模板（共 ${splitQuoteIndices.length}/${allQuoteCount} 处，独立单行对白仅占 ${Math.round(pureQuoteRatio * 100)}%），呈大模型标准对白分镜腔。`,
          instruction: '删掉夹在两截台词中间的“笑了笑/盯着他/摆了摆手/指了指/他说”填空小动作，按 GPT 黄金比例混排：40%–65% 写成干净独立单行对白“……”（连续裸台词不超过 3 行），其余 35%–55% 用顺手动作+冒号引出（如“老头打开铁皮箱：‘……’”）或句尾接“‘……’林昼说。”，夹心句全章最多留 2 处。',
        }
      }
    }
  }

  // Detect opposite extreme: 80%–100% unattributed bare radio-script quote stacks ("[75字等长叙事块] + [4–8行裸引号]")
  if (allQuoteCount >= 12 && (pureQuoteRatio > 0.76 || maxPureQuoteRun >= 5)) {
    let taggedBare = 0
    for (const { idx, run } of bareQuoteRunThirdPlusIndices) {
      if (run < 4 && pureQuoteRatio <= 0.85) continue
      const item = scoredParagraphs[idx]
      item.risk += run >= 4 ? 1.05 : 0.7
      if (!item.hotspot && taggedBare < 5 && (run === 4 || (run === 3 && pureQuoteRatio > 0.85))) {
        taggedBare++
        const pairedPara = idx > 0 && scoredParagraphs[idx - 1]?.isPureQuote
          ? `${paragraphs[idx - 1]}\n\n${paragraphs[idx]}`
          : paragraphs[idx]
        item.hotspot = {
          kind: 'bare-script-dialogue-monotony',
          severity: 2,
          paragraphIndex: idx,
          paragraph: pairedPara,
          reason: `全章无归属裸引号纯对白高达 ${Math.round(pureQuoteRatio * 100)}%（${pureQuoteCount}/${allQuoteCount} 处，最长连续 ${maxPureQuoteRun} 行裸台词），与等长叙事段机械交替成“广播剧台词刷屏”模板，在朱雀中易整段卡在 0.58 疑似 AI。`,
          instruction: '按 GPT 真人对白黄金比例混排（在 deaiRewrites 的 original 中原样复制此相邻双行对白）：给其中约 35%–50% 的裸台词接上顺手的具体小动作+冒号引出（如“老主任把钢笔一停，抬头看他：‘……’”“林昼拎着药袋退了半步：‘……’”）或句尾简短接“‘……’林昼说。”（严禁套用“‘前半句，’X笑了笑，‘后半句’”夹心模板！），使独立纯对白回落到 40%–65%、连续裸引号不超过 3 行，并穿插 4–10 字短促反问拉开台词与段落长短落差。',
        }
      }
    }
  }

  const narrIndices = []
  paragraphs.forEach((p, idx) => {
    if (!/^“[^”]+”$/u.test(p)) narrIndices.push(idx)
  })

  // Detect consecutive "他… / 主角名…" subject-start anaphora when paired with heavy deictic "那+量词" stuffing
  const pureNarrIndices = scoredParagraphs.map((item, idx) => (!item.hasQuote ? idx : -1)).filter(idx => idx >= 0)
  if (naClfPer1k >= 6.0) {
    let subjStreak = 0
    let taggedSubj = 0
    for (const idx of pureNarrIndices) {
      const p = paragraphs[idx]
      if (/^(?:他|她|林昼)/u.test(p)) {
        subjStreak++
        if (subjStreak >= 3) {
          const item = scoredParagraphs[idx]
          item.risk += 0.9
          if (!item.hotspot && taggedSubj < 3) {
            taggedSubj++
            item.hotspot = {
              kind: 'subject-start-monotony',
              severity: 1,
              paragraphIndex: idx,
              paragraph: p,
              reason: `连续 ${subjStreak} 个叙事段均以“他/主角名”机械起段且伴随密集“那+量词”指代，缺乏真人叙事的主语与视角切换。`,
              instruction: '改从眼前的物件、声音、光线变化或时间状态自然起段（如“铁钥匙挂上铜环时碰出一声轻响…”“屋里灭了灯…”），并删减多余的“那块/那片/那只”。',
            }
          }
        }
      } else {
        subjStreak = 0
      }
    }
  }

  // Detect standalone <=24-char 1-sentence stage-direction / suspense water-paragraphs
  if (
    shortStageIndices.length >= 4
    && (shortStageIndices.length / Math.max(1, pureNarrIndices.length) >= 0.25)
    && (touPer1k >= 5.0 || naClfPer1k >= 6.0 || splitQuoteRatio >= 0.32)
  ) {
    let taggedShort = 0
    for (const idx of shortStageIndices) {
      const item = scoredParagraphs[idx]
      item.risk += 1.25
      if (!item.hotspot && taggedShort < 4) {
        taggedShort++
        item.hotspot = {
          kind: 'one-line-suspense-water-beat',
          severity: 2,
          paragraphIndex: idx,
          paragraph: paragraphs[idx],
          reason: '把单个过场动作或悬念反应单独切成一二十字的单句水段，属网文大模型悬念注水与分镜换行高频特征。',
          instruction: '短行只留给独立纯对白（“……”），严禁单列一二十字的单句叙事水段；将其并入相邻叙事段，连着环境观察与心里实在算盘顺气写成 55–120 字完整段。',
        }
      }
    }
  }

  // Detect cross-speaker ambiguous bare "他" paragraph starts, monotonous >=140-char solo bricks, and fake-colloquial procedural particle stuffing
  const endsWithOtherActor = (p = '') => {
    const lastSent = String(p).split(/[。！？]+/u).map(s => s.trim()).filter(Boolean).at(-1) || ''
    if (!OTHER_NAMED_SPEAKER_ACT_RE.test(lastSent)) return false
    if (/[，,]\s*(?:林昼|许照|陈默|他(?!们))[^，,]*$/u.test(lastSent)) return false
    return !/(?:林昼|许照|陈默)[^。！？\n]*$/u.test(lastSent)
  }
  let ambigPronounCount = 0
  for (let i = 1; i < paragraphs.length; i++) {
    const curP = paragraphs[i]
    if (!/^他(?!们)/u.test(curP)) continue
    const prevP = paragraphs[i - 1]
    const prev2P = i >= 2 ? paragraphs[i - 2] : ''
    const prevEndsWithOther = endsWithOtherActor(prevP)
    const prevQuoteFromOther = /^“[^”]+”$/u.test(prevP) && endsWithOtherActor(prev2P) && !/^他(?!们)/u.test(prev2P)
    if (prevEndsWithOther || prevQuoteFromOther) {
      ambigPronounCount++
      const item = scoredParagraphs[i]
      item.risk += 1.35
      if (!item.hotspot) {
        item.hotspot = {
          kind: 'ambiguous-pronoun-switch',
          severity: 2,
          paragraphIndex: i,
          paragraph: curP,
          reason: '上一段动作或说话主体是另一名角色（如老主任/老头），本段切回视角人物却直接以光杆“他…”起头，造成中文主语指代错乱与机械代词打卡感。',
          instruction: '将本段段首的光杆“他”明确改回视角人物姓名（换人必点名）；同段后续分句适当保留 1 个自然的“他”或承前省略即可。',
        }
      }
    }
  }

  let brickStreak = []
  const flushBricks = () => {
    if (brickStreak.length >= 3) {
      for (const bIdx of brickStreak.slice(1)) {
        const item = scoredParagraphs[bIdx]
        item.risk += 1.45
        if (!item.hotspot) {
          item.hotspot = {
            kind: 'monotonous-solo-brick',
            severity: 2,
            paragraphIndex: bIdx,
            paragraph: paragraphs[bIdx],
            reason: `连续 ${brickStreak.length} 段均为 140–190 字等长纯叙事大砖头，缺乏真人独处/悬疑场的长短呼吸与转折留白。`,
            instruction: '在关灯、敲门试探或画面突变的关键节点用双换行 \\n\\n 拆开为“50–95字日常动作段 + 15–40字利落转折短段”，每段自然保留 1–2 个“他”衔接（勿删光“他”变成无主语说明书，也勿单段连刷五六个“他”），删去“先…再…这才…”报账词与解释句。',
          }
        }
      }
    }
    brickStreak = []
  }
  paragraphs.forEach((p, idx) => {
    const item = scoredParagraphs[idx]
    if (!item.hasQuote && item.paraChars >= 140) {
      brickStreak.push(idx)
    } else {
      flushBricks()
    }
  })
  flushBricks()

  const xianTotal = (source.match(PROCEDURAL_XIAN_RE) || []).length
  const daoModalTotal = (source.match(MODAL_DAO_RE) || []).length
  const fakeFillerTotal = (source.match(FAKE_COLLOQUIAL_FILLER_RE) || []).length
  if (chars >= 1150 && xianTotal >= 8 && per1k(xianTotal) >= 5.5 && (per1k(daoModalTotal) >= 3.5 || per1k(fakeFillerTotal) >= 5.5)) {
    const stuffedRanked = paragraphs
      .map((p, idx) => {
        const hits = (p.match(PROCEDURAL_XIAN_RE) || []).length
          + (p.match(MODAL_DAO_RE) || []).length
          + (p.match(FAKE_COLLOQUIAL_FILLER_RE) || []).length
        return { idx, hits, chars: scoredParagraphs[idx].paraChars }
      })
      .filter(x => x.hits >= 3 && x.chars >= 35)
      .sort((a, b) => b.hits - a.hits)
    let stuffedTagged = 0
    for (const cand of stuffedRanked) {
      const item = scoredParagraphs[cand.idx]
      item.risk += 1.25
      if (!item.hotspot && stuffedTagged < 3) {
        stuffedTagged++
        item.hotspot = {
          kind: 'procedural-particle-stuffing',
          severity: 2,
          paragraphIndex: cand.idx,
          paragraph: paragraphs[cand.idx],
          reason: `全章高频堆砌工序“先”（${xianTotal} 处）、语气“倒”（${daoModalTotal} 处）与“好歹/八成/顺手/干脆/这才”口头禅（${fakeFillerTotal} 处），呈刻意仿人类的“伪口语补丁腔”。`,
          instruction: '删去本段生硬塞入的“先/倒/八成/好歹/顺手/干脆/这才/压根”，改用干净自然的普通动词加趋向/结果补语平实叙述，不套“先A，再B，这才C”模板。',
        }
      }
    }
  }

  let narrParaCV = 0.5
  let threeSentNarrRatio = 0
  if (narrIndices.length >= 10) {
    const narrLens = narrIndices.map(idx => scoredParagraphs[idx].paraChars)
    const narrMean = narrLens.reduce((a, b) => a + b, 0) / narrLens.length
    const narrSd = Math.sqrt(narrLens.reduce((a, b) => a + (b - narrMean) ** 2, 0) / narrLens.length)
    narrParaCV = narrMean > 0 ? narrSd / narrMean : 0
    const threeSentIndices = narrIndices.filter(idx => scoredParagraphs[idx].sentCount === 3)
    threeSentNarrRatio = threeSentIndices.length / narrIndices.length
    if (threeSentNarrRatio >= 0.55 || (narrParaCV < 0.26 && threeSentNarrRatio >= 0.42)) {
      let tagged = 0
      for (const idx of threeSentIndices) {
        if (!scoredParagraphs[idx].hotspot && tagged < 3) {
          tagged++
          scoredParagraphs[idx].hotspot = {
            kind: 'three-sentence-block-monotony',
            severity: 1,
            paragraphIndex: idx,
            paragraph: paragraphs[idx],
            reason: `全章 ${(threeSentNarrRatio * 100).toFixed(0)}% 的叙事段均为“三句式等长豆腐块”（叙事段长离散度仅 ${narrParaCV.toFixed(2)}），句群节拍高度机械。`,
            instruction: '打碎“动作+观察+心理总结”三句式模板：删去末尾解释句压成 1–2 句利落短段，或顺着动作拆出独立单句反应段。',
          }
        }
      }
    }
  }

  // ~420-Han-char window check (matching Zhuque's ~512 Chinese BERT token chunks, 16/16 AUC = 1.000 across real segments):
  // Every ~420-char window must sustain spoken serial-verb flow, everyday common-100 vernacular (>= 46.2%),
  // low formal spatial/stage-manual vocabulary (< 4.2‰), and natural POV pronoun continuity in solo narration.
  const lowFlowWindowParaSet = new Set()
  let lowFlowWindowCount = 0
  let formalRegisterWindowCount = 0
  if (chars >= 900 && paragraphs.length >= 8) {
    const winGroups = []
    let curIdxs = []
    let curHan = 0
    for (let i = 0; i < paragraphs.length; i++) {
      curIdxs.push(i)
      curHan += scoredParagraphs[i].paraChars
      if (curHan >= 420 && i < paragraphs.length - 1) {
        winGroups.push(curIdxs)
        curIdxs = []
        curHan = 0
      }
    }
    if (curIdxs.length) {
      if (winGroups.length && curHan < 160) winGroups.at(-1).push(...curIdxs)
      else winGroups.push(curIdxs)
    }
    for (const idxs of winGroups) {
      const winText = idxs.map(i => paragraphs[i]).join('\n\n')
      const winLex = computeLexicalNaturalness(winText)
      const attrDeImbalance = (
        (winLex.oralFlowPer1k < 28.0 && winLex.deToFlowRatio >= 1.02)
        || (winLex.attrDePer1k >= 36.0 && winLex.deToFlowRatio >= 1.12)
        || (winLex.oralFlowPer1k < 24.5 && winLex.attrDePer1k >= 11.0)
      )
      const formalOrLowVernacular = (
        (winLex.formalWrittenHits >= 2 && winLex.formalWrittenPer1k >= 4.2)
        || (winLex.chars >= 260 && (
          winLex.common100Ratio < 0.442
          || (winLex.common100Ratio < 0.462 && (winLex.oralGlueRatio < 0.228 || winLex.formalWrittenHits >= 1 || winLex.pronounPer1k < 9.0))
        ))
      )
      const pronounDropout = winLex.unquotedChars >= 250 && winLex.pronounPer1k < 8.5 && winLex.heShePer1k < 4.5
      // 17/17 calibrated: ALL 10 green windows & 7 green segments have either oralGlueRatio >= 0.256 OR oralFlowPer1k >= 34.1;
      // r6's 5 orange windows ALL had oralFlowPer1k < 31.5 AND oralGlueRatio < 0.250 (clipped staccato Q&A + low-glue narration).
      const lowGlueAndFlow = winLex.chars >= 260 && winLex.oralFlowPer1k < 31.5 && winLex.oralGlueRatio < 0.252
      const colonFillerSpam = winLex.chars >= 260 && winLex.colonQuotePer1k >= 10.5 && (winText.match(/：“/gu) || []).length >= 5
      if (!attrDeImbalance && !formalOrLowVernacular && !pronounDropout && !lowGlueAndFlow && !colonFillerSpam) continue
      lowFlowWindowCount++
      if (formalOrLowVernacular || pronounDropout) formalRegisterWindowCount++
      for (const idx of idxs) lowFlowWindowParaSet.add(idx)
      if (colonFillerSpam) {
        const colonIdxs = idxs.filter(idx => ACTION_COLON_FILLER_RE.test(paragraphs[idx]) || /：“/u.test(paragraphs[idx]))
        ACTION_COLON_FILLER_RE.lastIndex = 0
        let cTag = 0
        for (const idx of colonIdxs.slice(1)) {
          ACTION_COLON_FILLER_RE.lastIndex = 0
          const item = scoredParagraphs[idx]
          if (!item.hotspot && cTag < 2) {
            cTag++
            item.hotspot = {
              kind: 'action-colon-filler-monotony',
              severity: 2,
              paragraphIndex: idx,
              paragraph: paragraphs[idx],
              reason: `所在 ~450 字窗口高频套用“[角色填空小动作]：‘……’”引语模板（达 ${winLex.colonQuotePer1k}‰，真人绿标仅 0–3‰），配合干瘪短问答呈典型大模型“动作填空”打卡腔。`,
              instruction: '删去“往椅背上一靠：/把钢笔往本上一搁：/在纸上点了两下：”这类无实质信息的填空小动作，直接改为干净的独立引号对白或句尾简短接“…X说。”，并让台词带上自然的口语虚词与语气词（的/了/呢/吧/啊/就/才/还/倒）。',
            }
          }
        }
      }
      const ranked = idxs
        .map(idx => {
          const pLex = computeLexicalNaturalness(paragraphs[idx])
          const score = attrDeImbalance
            ? (pLex.attrDePer1k * 1.15) - pLex.oralFlowPer1k
            : lowGlueAndFlow && !formalOrLowVernacular && !pronounDropout
              ? Math.max(0, 0.28 - pLex.oralGlueRatio) * 200 + Math.max(0, 36 - pLex.oralFlowPer1k)
              : (pLex.formalWrittenPer1k * 2.4) + Math.max(0, 0.50 - pLex.common100Ratio) * 120 - pLex.heShePer1k * 0.5
          return { idx, chars: scoredParagraphs[idx].paraChars, score }
        })
        .filter(x => x.chars >= 24)
        .sort((a, b) => b.score - a.score)
      let winTagged = 0
      for (const cand of ranked) {
        const item = scoredParagraphs[cand.idx]
        if (!item.hotspot && winTagged < 2) {
          winTagged++
          item.hotspot = attrDeImbalance
            ? {
                kind: 'window-attributive-de-imbalance',
                severity: 2,
                paragraphIndex: cand.idx,
                paragraph: paragraphs[cand.idx],
                reason: `所在 ~450 字朱雀检测窗口定语“的”偏密或口语顺承词不足（窗口定语“的” ${winLex.attrDePer1k}‰、顺承词“就/才/又/还/再/先”仅 ${winLex.oralFlowPer1k}‰，定语/顺承比 ${winLex.deToFlowRatio}，绿线须顺承词 >= 32‰ 且比值 <= 0.85）。`,
                instruction: '削减本段名词前的“X的Y”静态定语修饰，改用简短主语加普通动词与趋向/结果补语顺着往下写，保留日常口语“的/了/着/得/就/还”，不要硬塞“八成/好歹/顺手/先…这才…”口头禅。',
              }
            : lowGlueAndFlow && !formalOrLowVernacular && !pronounDropout
              ? {
                  kind: 'window-low-oral-glue-flow',
                  severity: 2,
                  paragraphIndex: cand.idx,
                  paragraph: paragraphs[cand.idx],
                  reason: `所在 ~450 字朱雀检测窗口语句过于紧绷干瘪，口语虚词粘合度仅 ${(winLex.oralGlueRatio * 100).toFixed(1)}%（绿线须 >= 26.5%）、顺承词仅 ${winLex.oralFlowPer1k}‰（绿线须 >= 34‰），易被朱雀整段判为 0.57 疑似 AI。`,
                  instruction: '把省字紧绷的短促句与书面词（如“独自去/心跳就没加快/底座纹丝不动/缓慢分开”）化开为松弛饱满的日常口语讲述句，补足自然的口语虚词（的、了、着、呢、吧、啊、就、才、又、还、也、都、倒、他、把），让算账与动作有真人说话的呼吸感。',
                }
              : pronounDropout && !formalOrLowVernacular
                ? {
                    kind: 'window-pronoun-dropout-stage-manual',
                    severity: 2,
                    paragraphIndex: cand.idx,
                    paragraph: paragraphs[cand.idx],
                    reason: `所在 ~450 字独处叙事窗口几乎没有“他/我/你”代词衔接（第三人称代词仅 ${winLex.heShePer1k}‰，总代词仅 ${winLex.pronounPer1k}‰，真人绿标窗口均在 14‰–35‰），反复直呼全名或拿死物作主语，呈生硬舞台说明书腔。`,
                    instruction: '视角人物点名出场后，后续动作与盘算正常用“他”自然顺承（不要把“钥匙顺手挂上铜环”写成无主语死物自发动作，也不要段段重复主角全名），并用日常口语与“V+得+…”补语（如“贴得挺牢/挡得严严实实”）把常用百字占比拉回 50% 左右。',
                  }
                : {
                    kind: 'window-formal-register-or-low-vernacular',
                    severity: 2,
                    paragraphIndex: cand.idx,
                    paragraph: paragraphs[cand.idx],
                    reason: `所在 ~450 字朱雀检测窗口书面空间/总结词偏重或白话常用字不足（常用百字 ${(winLex.common100Ratio * 100).toFixed(1)}% < 48%，书面词 ${winLex.formalWrittenPer1k}‰，代词 ${winLex.pronounPer1k}‰），极易把朱雀窗口推至 0.55–0.60 疑似 AI。`,
                    instruction: '把本段中的书面方位与公文词（如“独自/纹丝不动/缓慢分开/随后/外侧/内侧/正下方/右下角/对准位置/轮廓/对视着/临近/常规检查/提起了防备/紧跟着/仍牢牢/稳稳扣在”）全部换成平实口语（如“一个人/一点没动/慢吞吞分开/门外/门里/猫眼底下/纸角上/贴上去/粘得挺牢/盯着看/快高考了/普通检查/留了个心眼”），人物连续动作自然用“他”顺承，多用“的、了、得、就、才、还”日常白话字把常用百字拉到 50% 以上。',
                  }
        }
      }
    }
  }

  const hotspots = scoredParagraphs.map(item => item.hotspot).filter(Boolean)
  hotspots.sort((a, b) => b.severity - a.severity || a.paragraphIndex - b.paragraphIndex)

  return {
    metrics: {
      chars,
      paragraphs: paragraphs.length,
      avgSent: Number(avgSent.toFixed(1)),
      sdSent: Number(sdSent.toFixed(1)),
      commasPerSent: Number(commasPerSent.toFixed(2)),
      avgQuoteLen: Number(avgQuoteLen.toFixed(1)),
      aiModPer1k: per1k(aiModCount),
      bodyTicsPer1k: per1k(bodyTicCount),
      clichePer1k: per1k(clicheCount + cueCount + adverbDaoCount + stackedAttrCount),
      common100Ratio: chapterLex.common100Ratio,
      oralGlueRatio: chapterLex.oralGlueRatio,
      narrCommon100Ratio: narrLex.common100Ratio,
      narrOralGlueRatio: narrLex.oralGlueRatio,
      oralFlowPer1k: chapterLex.oralFlowPer1k,
      attrDePer1k: chapterLex.attrDePer1k,
      deToFlowRatio: chapterLex.deToFlowRatio,
      formalWrittenPer1k: chapterLex.formalWrittenPer1k,
      colonQuotePer1k: chapterLex.colonQuotePer1k,
      heShePer1k: chapterLex.heShePer1k,
      pronounPer1k: chapterLex.pronounPer1k,
      lowFlowWindowCount,
      formalRegisterWindowCount,
      hardVerbPer1k: chapterLex.hardVerbPer1k,
      anatomyPer1k: chapterLex.anatomyPer1k,
      indirectSynopsisCount,
      narrParaCV: Number(narrParaCV.toFixed(2)),
      threeSentNarrRatio: Number(threeSentNarrRatio.toFixed(2)),
      quoteParagraphs: allQuoteCount,
      splitQuoteRatio: Number(splitQuoteRatio.toFixed(2)),
      pureQuoteRatio: Number(pureQuoteRatio.toFixed(2)),
      maxPureQuoteRun,
      shortStageNarrCount: shortStageIndices.length,
      touPer1k,
      naClfPer1k,
    },
    hotspots: hotspots.slice(0, 14),
    _lowFlowWindowParaSet: lowFlowWindowParaSet,
    _scoredParagraphs: scoredParagraphs,
    _paragraphs: paragraphs,
  }
}

// Group paragraphs into ~220-char merged segments (mirroring Zhuque is_merge=true behavior)
// and compute human / suspected / AI segment ratio.
export function estimateHumanAuthorship(text = '', { target = HUMAN_AUTHORSHIP_TARGET, fingerprintReport = null } = {}) {
  const report = fingerprintReport?._paragraphs ? fingerprintReport : analyzeProseFingerprints(text)
  const paragraphs = report._paragraphs || []
  const scored = report._scoredParagraphs || []
  if (!paragraphs.length) {
    return { humanRatio: 0, aiRatio: 0, suspectedRatio: 0, target, passed: false, segments: [], hotspots: [] }
  }

  const MERGE_TARGET_CHARS = 220
  const lowFlowSet = report._lowFlowWindowParaSet || new Set()
  const rawSegments = []
  let bucket = []
  let bucketIdxs = []
  let bucketChars = 0
  let bucketRisk = 0
  let shortLines = 0
  let memeLines = 0
  let bucketDiscourse = 0
  let bucketSounds = 0
  let bucketTelegraphic = 0
  let bucketSimiles = 0
  let bucketQuoteParas = 0
  let bucketSplitQuotes = 0
  let bucketPureQuotes = 0
  let bucketShortStage = 0
  let bucketTou = 0
  let bucketNaClf = 0

  const flushBucket = () => {
    if (!bucket.length) return
    const textJoined = bucket.join('\n\n')
    const avgLineChars = bucketChars / bucket.length
    const periods = (textJoined.match(/。/gu) || []).length
    const commas = (textJoined.match(/，/gu) || []).length
    const leCount = (textJoined.match(/了/gu) || []).length
    const quoteChars = (textJoined.match(/“[^”]*”/gu) || []).reduce((s, q) => s + q.length, 0)
    const isDialogueHeavy = quoteChars > bucketChars * 0.45
    const commaRatio = periods > 0 ? commas / periods : commas
    const segLex = bucketChars >= 120 ? computeLexicalNaturalness(textJoined) : null
    const highOralFlow = Boolean(segLex && segLex.oralFlowPer1k >= 28)
    const lowFluencyPenalty = !isDialogueHeavy && !highOralFlow && bucketChars >= 120 && leCount <= 1 && bucketDiscourse === 0 && commas < periods * 1.1 ? 1.2 : 0
    // Also penalize comma-spliced action chains (turning periods into commas without oral "了" or sequential flow particles)
    const actionChainPenalty = !isDialogueHeavy && !highOralFlow && bucketChars >= 160 && commaRatio > 2.4 && (leCount * 1000 / bucketChars) < 18 ? 1.3 : 0
    const soundSimilePenalty = (bucketSounds >= 2 ? 1.0 : 0) + (bucketSimiles >= 2 ? 0.9 : 0) + (bucketTelegraphic >= 2 && bucketDiscourse === 0 ? 1.2 : 0)
    const waterfallPenalty = (shortLines >= 5 && avgLineChars < 16 && bucketRisk > 0 ? 1.2 : 0) + (memeLines >= 1 && bucketRisk > 0 ? 1.0 : 0)
    const chapSplitRatio = report.metrics?.splitQuoteRatio || 0
    const chapPureRatio = report.metrics?.pureQuoteRatio || 0
    const chapQuoteParas = report.metrics?.quoteParagraphs || 0
    const chapMaxPureRun = report.metrics?.maxPureQuoteRun || 0
    const chapNarrCV = typeof report.metrics?.narrParaCV === 'number' ? report.metrics.narrParaCV : 0.5
    const splitSandwichPenalty = chapSplitRatio >= 0.30
      ? (bucketSplitQuotes >= 2 && bucketPureQuotes === 0 ? 1.55 : 0) + (bucketSplitQuotes >= 3 ? 0.85 : 0)
      : 0
    const bareScriptPenalty = (chapQuoteParas >= 12 && (chapPureRatio > 0.76 || chapMaxPureRun >= 5))
      ? (bucketPureQuotes >= 3 && bucketPureQuotes === bucketQuoteParas
        ? 1.85
        : (bucketPureQuotes === 2 && bucketPureQuotes === bucketQuoteParas && chapPureRatio > 0.85 && chapNarrCV < 0.28 ? 1.75 : 0))
      : 0
    const deicticLocativePenalty = !isDialogueHeavy
      ? (bucketTou >= 4 ? 1.65 : bucketTou >= 3 && bucketNaClf >= 2 ? 1.35 : 0) + (bucketNaClf >= 4 ? 1.45 : bucketNaClf === 3 && bucketTou >= 2 ? 1.15 : 0)
      : 0
    const choppyStagePenalty = (
      bucketShortStage >= 2
      && (bucketTou >= 3 || bucketNaClf >= 3 || (chapSplitRatio >= 0.32 && bucketSplitQuotes >= 2))
    ) ? 1.35 : 0
    let densityPenalty = 0
    if (bucketChars >= 140 && segLex) {
      if (segLex.hardVerbPer1k >= 14) densityPenalty += 1.4
      else if (segLex.hardVerbPer1k >= 9) densityPenalty += 0.8
      if (segLex.anatomyPer1k >= 36) densityPenalty += 1.2
      else if (segLex.anatomyPer1k >= 28) densityPenalty += 0.6
      if (segLex.common100Ratio < 0.38 && !highOralFlow) densityPenalty += 1.2
      else if (segLex.common100Ratio < 0.42 && segLex.hardVerbPer1k >= 8) densityPenalty += 0.8
      if (segLex.oralGlueRatio < 0.175 && !highOralFlow) densityPenalty += 1.1
      else if (segLex.oralGlueRatio < 0.21 && (segLex.hardVerbPer1k >= 8 || segLex.anatomyPer1k >= 28)) densityPenalty += 0.8
      if (segLex.bareClfHits >= 2) densityPenalty += 0.8
    }
    const windowFlowPenalty = bucketIdxs.some(idx => lowFlowSet.has(idx)) ? 1.75 : 0
    const totalRisk = bucketRisk + waterfallPenalty + lowFluencyPenalty + actionChainPenalty + soundSimilePenalty + densityPenalty + splitSandwichPenalty + bareScriptPenalty + deicticLocativePenalty + choppyStagePenalty + windowFlowPenalty
    // Label: 0 = human, 2 = suspected AI, 1 = AI
    const label = totalRisk >= 3.2 ? 1 : totalRisk >= 1.7 ? 2 : 0
    rawSegments.push({
      text: textJoined,
      chars: bucketChars,
      risk: Number(totalRisk.toFixed(2)),
      label,
    })
    bucket = []
    bucketIdxs = []
    bucketChars = 0
    bucketRisk = 0
    shortLines = 0
    memeLines = 0
    bucketDiscourse = 0
    bucketSounds = 0
    bucketTelegraphic = 0
    bucketSimiles = 0
    bucketQuoteParas = 0
    bucketSplitQuotes = 0
    bucketPureQuotes = 0
    bucketShortStage = 0
    bucketTou = 0
    bucketNaClf = 0
  }

  for (let i = 0; i < paragraphs.length; i++) {
    const item = scored[i] || scoreParagraphAiSignals(paragraphs[i], i, paragraphs)
    bucket.push(paragraphs[i])
    bucketIdxs.push(i)
    bucketChars += item.paraChars
    bucketRisk += item.risk
    bucketDiscourse += item.discourseHits || 0
    bucketSounds += item.soundHits || 0
    bucketTelegraphic += item.telegraphicHits || 0
    bucketSimiles += item.simileHits || 0
    if (item.hasQuote) bucketQuoteParas++
    if (item.isSplitQuote) bucketSplitQuotes++
    if (item.isPureQuote) bucketPureQuotes++
    if (item.shortStageBeat) bucketShortStage++
    bucketTou += item.touHits || 0
    bucketNaClf += item.naClfHits || 0
    if (item.paraChars <= 16) shortLines++
    if (item.memePunct) memeLines++
    if (bucketChars >= MERGE_TARGET_CHARS && i < paragraphs.length - 1) flushBucket()
  }
  if (bucket.length && rawSegments.length && bucketChars < 80) {
    const prev = rawSegments.at(-1)
    prev.text += '\n\n' + bucket.join('\n\n')
    prev.chars += bucketChars
    prev.risk = Number((prev.risk + bucketRisk).toFixed(2))
    prev.label = prev.risk >= 3.2 ? 1 : prev.risk >= 1.8 ? 2 : 0
  } else {
    flushBucket()
  }

  // Global structural burstiness check (detect uniform ~75-char paragraph blocks OR monotonous 3-sentence narrative blocks masked by occasional quotes)
  const paraLens = paragraphs.map(p => manuscriptCharacterCount(p))
  const paraMean = paraLens.reduce((a, b) => a + b, 0) / paraLens.length
  const paraSd = Math.sqrt(paraLens.reduce((a, b) => a + (b - paraMean) ** 2, 0) / paraLens.length)
  const paraCV = paraMean > 0 ? paraSd / paraMean : 0
  const hasAnyQuotes = paragraphs.some(p => /“[^”]+”/u.test(p))
  const pureDialogueCount = paragraphs.filter(p => /^“[^”]+”$/u.test(p)).length
  const narrCount = paragraphs.length - pureDialogueCount
  const narrParaCV = typeof report.metrics?.narrParaCV === 'number' ? report.metrics.narrParaCV : paraCV
  const threeSentNarrRatio = report.metrics?.threeSentNarrRatio || 0
  const narrMonotonyPenalty = narrCount >= 10 && (
    threeSentNarrRatio >= 0.60
    || (threeSentNarrRatio >= 0.50 && narrParaCV < 0.30)
    || (narrParaCV < 0.25 && threeSentNarrRatio >= 0.40)
  ) ? 1.65 : 0
  const uniformBlockPenalty = (paragraphs.length >= 10
    ? ((paraCV < 0.36 ? 1.8 : paraCV < 0.40 ? 0.9 : 0) + (hasAnyQuotes && pureDialogueCount === 0 ? 0.9 : 0))
    : 0) + narrMonotonyPenalty
  if (uniformBlockPenalty > 0) {
    for (const seg of rawSegments) {
      seg.risk = Number((seg.risk + uniformBlockPenalty).toFixed(2))
      seg.label = seg.risk >= 3.2 ? 1 : seg.risk >= 1.7 ? 2 : 0
    }
  }

  const totalWeight = rawSegments.reduce((sum, seg) => sum + Math.max(1, seg.chars), 0)
  const ratioOf = targetLabel => Number((
    rawSegments.filter(s => s.label === targetLabel).reduce((sum, s) => sum + Math.max(1, s.chars), 0) / totalWeight
  ).toFixed(4))
  const humanRatio = ratioOf(0)
  const aiRatio = ratioOf(1)
  const suspectedRatio = ratioOf(2)

  return {
    humanRatio,
    aiRatio,
    suspectedRatio,
    target,
    passed: humanRatio >= target,
    segments: rawSegments,
    hotspots: report.hotspots,
    metrics: report.metrics,
  }
}

// Editorial findings are evidence, never instructions to silently rewrite a draft.
export function checkManuscript(text = '', { targetLength = 0, lengthRange } = {}) {
  const source = String(text)
  const findings = []
  const add = (id, severity, reason, from, to, blocking = false) => findings.push({
    id, severity, reason, from, to, evidence: source.slice(from, to), blocking,
  })
  if (!source.trim()) add('empty', 'high', '正文为空，请先写入正文。', 0, source.length, true)
  // Anchor to directive phrases, not ordinary character dialogue or short sentences.
  for (const match of source.matchAll(/(?:本章停在[^\n。]{0,180}(?:。|$)|下一章必须[^\n。]{0,180}(?:。|$)|我(?:将|会)按\s*Novel Studio[^\n。]{0,240}(?:。|$)|(?:^|\n)\s*```(?:json)?|\{\s*"manuscript"\s*:)/g)) {
    const prefix = source.slice(0, match.index)
    if (/^(本章停在|下一章必须)/.test(match[0]) && prefix.lastIndexOf('“') > prefix.lastIndexOf('”')) continue
    add('instruction-or-envelope', 'high', '疑似创作指令或传输格式混入；请核对原句，不会自动删除。', match.index, match.index + match[0].length)
  }
  const seen = new Map()
  for (const match of source.matchAll(/[^\n]+/g)) {
    const paragraph = match[0].trim()
    if (paragraph.length < 80) continue
    if (seen.has(paragraph)) add('duplicate-paragraph', 'high', '发现重复长段落，请确认是否为有意复现。', match.index, match.index + match[0].length)
    seen.set(paragraph, match.index)
  }
  const hanCount = manuscriptCharacterCount(source)
  if (lengthRange?.maximum > 0 && (hanCount < lengthRange.minimum || hanCount > lengthRange.maximum)) {
    add('length', 'warning', `当前 ${hanCount} 中文字，本轮范围为 ${lengthRange.minimum}–${lengthRange.maximum} 字。`, 0, 0)
  } else if (!lengthRange?.maximum && targetLength > 0 && (hanCount < targetLength * .9 || hanCount > targetLength * 1.2)) {
    add('length', 'warning', `当前 ${hanCount} 中文字，目标约 ${targetLength} 字；可局部扩写、删减或保留。`, 0, 0)
  }
  const authorship = source.trim() ? estimateHumanAuthorship(source) : null
  return {
    schemaVersion: 1,
    hanCount,
    findings,
    blocked: findings.some(item => item.blocking),
    ...(authorship && { humanAuthorship: { humanRatio: authorship.humanRatio, aiRatio: authorship.aiRatio, suspectedRatio: authorship.suspectedRatio, passed: authorship.passed } }),
    scope: '仅本地格式与明显异常检查；文学性、事实语义由独立审稿判断。',
  }
}
