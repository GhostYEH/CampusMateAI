// One registry for the teacher's preview, lesson preparation and in-world route.
// A discipline describes what to investigate. The separate lesson path describes
// what the learner will DO with it. Site numbers are preferences, never grants.
const catalog = [
  ['number','数与代数',[
    ['fractions','分数与等值','异分母|通分|分数加|分数减|约分|分数的|fractions?', 'reasoning-representation',[22,9,27],'两块大小不同的饼各取一半，合起来一定是一整块吗？'],
    ['ratio','比与比例','正比例|反比例|比例尺|百分数|按比例|百分比','reasoning-modeling',[22,29,27],'把两边同时放大一倍，什么关系没有变？'],
    ['algebra','方程与不等式','方程|不等式|代数式|配方法|因式分解|equation','reasoning-modeling',[22,13,9],'把结果代回题里的条件，哪一条最值得先检查？'],
    ['linear','一次函数与斜率','一次函数|直线斜率|线性函数|linear function','experiment-trend',[22,10,13],'两条直线经过同一个点，往右走一步，高度会怎样变？'],
    ['quadratic','二次函数与开口','二次函数|抛物线|quadratic function','experiment-trend',[22,10,13],'保持顶点不变，怎样让抛物线开口更窄？'],
    ['count','计数与位值','数数|点数物品|认识数字|数的认识|数一数|数位|十进位|个位和十位|凑十法','reasoning-verify',[19,29,27],'把这些果子分成几堆再数一次，怎样才能一个都不漏？'],
    ['arithmetic','四则运算','加减法|乘除法|乘法口诀|四则混合|四则运算|口算|竖式|进位加|退位减|找零|元角分','reasoning-verify',[27,29,9],'柜台上有一笔账，除了再算一遍，你还会怎样检查？'],
    ['clock','钟表与时刻','认识时间|钟表|时钟|钟面|时针|分针|整点|半点|时分秒|经过时间|读钟','reasoning-representation',[4,20,28],'公告写着九点半，钟面上的短针应该正指着九吗？'],
    ['units','量与单位','单位换算|长度单位|质量单位|计量单位|克和千克|米和厘米|千米和米|升和毫升','reasoning-modeling',[29,27,9],'两张清单上数字不同，货物的数量就一定不同吗？'],
    ['graph','函数图像与性质','对数函数|指数函数|幂函数|反比例函数|函数图像|函数图象|函数的图像|函数的图象|定义域|单调性','reasoning-representation',[22,9,15],'只知道图像经过两个点，你能确定中间每一点的位置吗？'],
  ]],
  ['geometry','几何与空间',[
    ['triangles','三角形与勾股','勾股|三角形|全等|相似形|毕达哥拉斯','reasoning-proof',[22,13,9],'删掉一条已知条件，你的结论还成立吗？'],
    ['circle','圆与圆周率','圆周率|圆的周长|圆的面积|圆心角|扇形','reasoning-representation',[22,14,9],'圆的半径翻倍，周长和面积会一起翻倍吗？'],
    ['space','立体几何','立体几何|三视图|展开图|棱柱|圆柱|圆锥|正方体|长方体','reasoning-representation',[22,30,13],'从正面看一样的物体，换到侧面还会一样吗？'],
    ['transform','对称与变换','轴对称|中心对称|平移变换|旋转变换|图形变换','reasoning-representation',[22,30,24],'移动前后，哪两个对应点能证明你的判断？'],
    ['area','面积与周长','面积|周长|梯形|平行四边形|长方形','reasoning-verify',[22,13,29],'围出相同长度的边界，里面的面积也一定相同吗？'],
  ]],
  ['higher','高等数学',[
    ['matrix','矩阵与线性空间','矩阵|线性相关|线性无关|特征向量|行列式|线性代数|matrix rank','reasoning-representation',[22,15,9],'多加一列，什么时候并没有多出一个独立方向？'],
    ['limit','数列与极限','等差数列|等比数列|极限|收敛|无穷级数','reasoning-proof',[22,9,15],'眼前几项很接近，凭什么相信后面的项也一样？'],
    ['derivative','导数与优化','导数|求导|微分|极值|梯度下降|derivative','reasoning-modeling',[22,10,15],'平均变化率怎样一步步接近某一点的变化率？'],
    ['integral','积分与累积','积分|黎曼和|曲线下面积|integral','reasoning-representation',[22,16,10],'把同一段区间切得更细，累积量的估计会怎样变？'],
    ['trig','三角函数与周期','三角函数|正弦|余弦|弧度制|正切函数','reasoning-representation',[22,20,10],'沿圆周转动时，哪些位置会出现相同的高度？'],
  ]],
  ['data','概率与统计',[
    ['mean','平均数与代表值','平均数|平均值|中位数|众数|arithmetic mean','experiment-trend',[22,9,18],'只改一条特别大的记录，哪种代表值会更容易受影响？'],
    ['probability','随机性与概率','概率|随机事件|独立事件|条件概率|贝叶斯|probability','reasoning-verify',[22,18,27],'同一件事换一个样本范围，概率还相同吗？'],
    ['sampling','抽样与偏差','抽样|样本偏差|样本量|问卷调查|幸存者偏差','evidence-argument',[19,9,25],'这份记录里，最容易被漏掉的是谁？'],
    ['chart','图表识读','柱状图|折线图|统计图|数据可视化|散点图|饼图','evidence-argument',[9,22,25],'换一条纵轴刻度，同一批数据看起来会有多不同？'],
    ['correlation','相关与因果','相关性|相关系数|回归分析|因果推断|混杂因素','evidence-argument',[9,18,22],'两项数据一起变化，能排除第三个因素吗？'],
  ]],
  ['mechanics','力学与运动',[
    ['pendulum','单摆周期','单摆|摆长|钟摆|pendulum','experiment-trend',[10,8,22],'只把摆线加长一点，来回一次会更快还是更慢？'],
    ['friction','摩擦与滑行','摩擦|滑行距离|粗糙程度|sliding friction','experiment-conditions',[10,13,8],'换了表面以后，怎样才能公平比较两次滑行？'],
    ['lever','杠杆与平衡','杠杆|力臂|力矩|跷跷板|天平平衡','experiment-calibrate',[10,14,22],'同一块砝码挪近支点，另一边还会保持水平吗？'],
    ['motion','速度与受力','加速度|匀速|牛顿|惯性|运动学|动量|机械能','reasoning-modeling',[10,15,22],'把运动分成两段，哪一段的速度变化更明显？'],
    ['fall','下落与落地速度','自由落体运动|自由落体|下落速度|落地速度|下落时间|高处落下|落体运动','experiment-conditions',[10,8,22],'两次落下的高度不同，还要知道什么才能比较落地速度？'],
    ['water','浮力与压强','浮力|压强|阿基米德|排水量|密度','experiment-conditions',[10,16,28],'比较两次下沉的情况，哪些量应该保持相同？'],
  ]],
  ['physics','光电声热',[
    ['circuit','电路与电阻','欧姆|电流|电阻|电路|电压|串并联|ohm.s law','experiment-trend',[10,8,13],'想比较两次读数，哪个条件一定要先说清楚？'],
    ['magnet','磁场与感应','电磁感应|电磁铁|磁场|磁力线|磁通量','experiment-trend',[10,13,8],'换一个运动方向，原来的判断还成立吗？'],
    ['optics','光线与成像','光路|光线|光的反射|反射定律|光的折射|光.{0,6}折射|入射角|反射角|折射角|折射率|平面镜|透镜|成像|光学|光的色散|light reflection|light refraction|ray diagram','experiment-trend',[10,20,22],'先找出光的传播方向，哪一处发生了改变？'],
    ['waves','声学与波动','声波|音调|响度|声学|声音的|共振|波长|多普勒','experiment-trend',[10,3,8],'声音更响，就一定更高吗？'],
    ['evaporation','蒸发与晾干','蒸发(?!皿)(?!结晶)|晾干|晾衣服|晒衣服|湿衣服|湿毛巾|衣服.{0,10}干得|水洼.{0,8}变干|evaporation','experiment-conditions',[21,16,10],'想单独比较一种因素，你会挑哪两组其他条件相同的记录？'],
    ['condensation','凝露与起雾','起雾|液化|冷凝|凝露|露珠|杯壁.{0,8}水珠|玻璃.{0,8}水珠|窗户.{0,8}水汽|condensation','explanation-cause',[21,10,16],'玻璃上的小水滴来自玻璃里面，还是靠近它的空气？'],
    ['phase','物态与相变','物态变化|相变|水的三态|固液气|熔化|凝固|结冰|融冰|冰块.{0,8}化|升华|凝华|霜的形成','explanation-contrast',[10,21,16],'先后出现的两种状态，你会根据什么把它们分清？'],
    ['heat','温度与热传递','热传递|热量|比热|内能|热力学|沸点|汽化','experiment-conditions',[10,21,8],'要分辨热量和温度，得先知道物体的哪些条件？'],
  ]],
  ['chem','化学与材料',[
    ['ions','离子与化学键','化学键|离子|共价键|晶体|导电性|原子结构','explanation-contrast',[11,8,32],'同样的粒子，位置和活动范围不同时会有什么不同？'],
    ['solution','溶液与浓度','溶液|溶解度|饱和溶|溶质|溶剂|质量分数','reasoning-modeling',[11,8,16],'只改变溶剂的量，哪些量还和原来一样？'],
    ['reaction','反应与守恒','配平|化学方程式|质量守恒|化学反应|氧化还原','reasoning-verify',[11,8,9],'把反应前后的元素逐一对上，哪里还不守恒？'],
    ['acid','酸碱与指示','酸碱|酸性|碱性|指示剂|中和反应|pH值','evidence-argument',[11,8,16],'同一种颜色的记录，能确定液体的准确组成吗？'],
    ['materials','材料性质','材料性质|合金|高分子|材料科学|金属性质|复合材料','project-tradeoff',[11,30,31],'同一件作品要更轻还要更结实，你会怎样选材？'],
  ]],
  ['life','生命与环境',[
    ['plant','植物与光合','光合作用|光合|植物|蒸腾|叶绿素|幼苗|叶脉|种子','experiment-conditions',[12,17,18],'如果两组记录里有两个条件同时不同，还能解释差异吗？'],
    ['ecosystem','生态与食物网','生态|食物链|食物网|生物多样性|种群|群落','explanation-cause',[18,12,16],'一种生物数量变化，最先受到影响的会是谁？'],
    ['bird','动物与物候','鸟类|候鸟|观鸟|迁徙|物候|动物行为','evidence-argument',[18,12,21],'今天记录得更少，就能断定这里的数量变少了吗？'],
    ['cells','生命结构','细胞|组织与器官|呼吸作用|血液循环|人体结构','explanation-contrast',[12,8,9],'换一个观察尺度，你能说清结构和功能的联系吗？'],
    ['habitat','栖息地保护','环境保护|栖息地|湿地|环境污染|节能减排|碳循环','project-pilot',[18,16,12],'如果只试一小片区域，怎样看出保护措施有没有效果？'],
  ]],
  ['earth','地球与水文',[
    ['geology','岩石与构造','火山|岩石|板块|地质|矿物|矿石|矿产|地震|地壳','explanation-cause',[32,31,22],'只看外形相似，能判断两块岩石经历过同样的过程吗？'],
    ['terrain','地形与地图','等高线|地图判读|经纬度|地形图|地势|地貌','reasoning-representation',[26,22,32],'从图上哪一处能看出坡度变化？'],
    ['river','流域与水循环','水循环|水文|流域|河流地貌|河流|地下水|径流|水土流失','explanation-cause',[16,21,18],'落在山坡的水，可能沿着几条不同的路到达河里？'],
    ['supply','用水与调度','节水|水资源|水量|供水|水利|水库','project-budget',[16,29,18],'上游多留一份水，下游要怎样调整？'],
    ['settlement','聚落与交通','聚落|城市化|人口分布|人文地理|交通区位|港口选址','project-tradeoff',[28,26,25],'把道路和水源一起考虑，你还会选原来的位置吗？'],
  ]],
  ['sky','气象与天文',[
    ['cloud','云雾与降水','云.{0,8}雨|云的形成|云层|下雨|降水|降雨|结露|凝结|水蒸气|云雾','explanation-cause',[21,16,18],'同样看见云，为什么有时地上没有雨？'],
    ['weather','风与天气','气象|天气|气候|风速|风向|大气环流|季风|气压','evidence-argument',[21,16,20],'相邻两次观测差别很大，还要核对哪些条件？'],
    ['moon','月相与食','月相|月食|日食|月球|新月|满月|moon phase','reasoning-representation',[20,22,10],'月亮被照亮的部分和我们看到的亮面完全相同吗？'],
    ['day','昼夜交替','白天.{0,5}夜晚|白天.{0,5}黑夜|白天.{0,5}晚上|天黑|日出日落|昼夜更替|昼夜|地球的自转|地球自转','explanation-cause',[20,21,26],'我这里刚天亮，地球另一边的小伙伴也能看到太阳吗？'],
    ['seasons','四季与公转','四季|春夏秋冬|季节变化|地球的公转|地球公转|黄赤交角|地轴倾斜','experiment-trend',[20,21,26],'同一月份，南北半球的季节为什么会不同？'],
    ['sun','太阳高度与日影','太阳高度|日晷|影长|日影|影子长短|杆影','experiment-trend',[20,21,10],'同一根杆子，影子在一天里会怎样变化？'],
    ['cosmos','星图与轨道','天文|太阳系|星座|星图|星空|星系|天体|行星|万有引力','explanation-cause',[20,10,22],'要比较两个时刻的相对位置，你会选什么做参照？'],
  ]],
  ['code','编程与算法',[
    ['binary','折半与查找','二分查找|折半查找|二分搜索|binary search','debugging-search',[15,9,22],'一排已经排好的编号，怎样一次排除尽量多的候选？'],
    ['loop','循环与索引','循环边界|循环越界|循环语句|循环变量|数组下标|索引越界|for循环|while循环|range\\(|python.{0,12}循环','debugging-boundary',[15,9,13],'列表只剩一个元素时，循环体实际执行几次？'],
    ['recursion','递归与状态','递归|调用栈|回溯算法|动态规划|递推|recursion','debugging-trace',[15,22,9],'把输入缩到最小，哪一步会停止继续调用？'],
    ['structure','排序与数据结构','排序算法|冒泡|快速排序|归并排序|链表|二叉树|队列|栈结构|数据结构','debugging-trace',[15,9,29],'追踪一个元素，每一轮后它到了哪里？'],
    ['test','测试与排错','调试|排错|单元测试|代码测试|编程|写程序|python|javascript|程序设计','debugging-testing',[15,13,9],'你能找出一个最小输入，让错误稳定出现吗？'],
  ]],
  ['digital','数字素养与智能',[
    ['bits','进制与数据表示','二进制|十六进制|进制转换|数字编码|字符编码|0和1|零和一|比特位|二进位','reasoning-representation',[15,9,22],'机器人显示 10，换一种进制读它，数量还相同吗？'],
    ['model','机器学习','机器学习|神经网络|人工智能|深度学习|大模型|过拟合|模型训练','evidence-argument',[15,9,22],'在见过的例子上表现很好，换一批例子也会一样吗？'],
    ['media','信息辨伪','信息辨别|虚假信息|事实核查|网络谣言|媒介素养|信息检索','evidence-sources',[9,25,24],'几篇内容相同的报道，最早都来自哪里？'],
    ['database','数据库与表格','数据库|数据表|电子表格|数据透视|excel|sql','procedure-workflow',[9,15,29],'把两张表合在一起，哪一列能帮你检查重复？'],
    ['systems','系统与网络','操作系统|计算机网络|网络协议|进程调度|缓存机制|计算机组成','explanation-cause',[15,9,13],'从发出请求到收到结果，中间哪一步最容易被忽略？'],
    ['ethics','数字伦理','数据隐私|个人信息|算法偏见|数字伦理|数字公民','project-tradeoff',[9,4,25],'完成同一个目标，哪些信息其实可以不收集？'],
  ]],
  ['language','语文与文学',[
    ['pinyin','拼音与声调','拼音|声母|韵母|拼读|整体认读|轻声|四声|声调','explanation-contrast',[24,3,9],'同样写成 ma，换一个声调，能讲出一个不同的意思吗？'],
    ['hanzi','汉字与偏旁','偏旁|部首|形近字|形声字|识字|汉字结构|同音字|字形辨析','evidence-reading',[24,35,9],'“晴”和“睛”只差一个偏旁，放回句子里你怎么选？'],
    ['poetry','诗词与意象','诗词|古诗|诗歌|意象|唐诗|宋词|现代诗','evidence-reading',[24,25,3],'把一个意象换成直白的说明，读起来有什么变化？'],
    ['classic','文言与语境','古文|文言文|古汉语|通假字|一词多义','evidence-reading',[24,25,9],'这个词放回前后两句，哪种解释更说得通？'],
    ['rhetoric','修辞辨析','比喻|拟人|修辞|排比|夸张|借代','explanation-contrast',[24,3,9],'删掉你最在意的几个字，表达效果还在吗？'],
    ['story','叙事与人物','人物心情|人物形象|人物描写|人物性格|散文|小说|细读|阅读理解|童话|人物细节|语文.{0,12}细节|叙事视角','evidence-reading',[24,25,9],'哪一个动作或一句台词改变了你对人物的判断？'],
    ['argument','议论与论据','论点|论据|论证|议论文|观点与事实|逻辑谬误','evidence-argument',[25,9,24],'如果去掉最有力的一条依据，结论还站得住吗？'],
  ]],
  ['writing','写作与传播',[
    ['narrative','情节与细节','续写|动作描写|故事创作|写故事|记叙文|写景|描写人物','creation-story',[24,3,9],'不直接说出心情，读者还能从哪里发现它？'],
    ['mail','书信与邮件','写信|书信|邮件|邀请函|申请书|回信|email','creation-copy',[4,28,9],'收信人读完第一句，知道你希望他做什么吗？'],
    ['guide','导览与说明','导览词|说明文|解说词|展签|介绍词','creation-copy',[24,26,28],'第一次来的人听完你的介绍，会先看向哪里？'],
    ['speech','演讲与提案','演讲|演说|发言稿|主持稿|讲稿','creation-copy',[3,4,24],'听众离开时，最该记住你说的哪一句？'],
    ['revision','改稿与润色','作文|改稿|改写|润色|写作|仿写','creation-revision',[24,9,3],'把两版放在一起，改过的那一句让读者多知道了什么？'],
  ]],
  ['speech','语言与交际',[
    ['directions','问路与地标','问路|指路|确认方向|打听路线|asking for directions','conversation-directions',[28,3,27],'听到“过桥再转弯”，你还得确认哪个细节？'],
    ['service','购物与点餐','点餐|点咖啡|买咖啡|点菜|买东西|购物对话|餐厅|退换货|接待|订房|ordering food','conversation-service',[27,28,3],'对方没听清数量，你会怎样再确认一遍？'],
    ['interview','采访与澄清','采访|访谈|面谈|追问|interview','conversation-interview',[3,24,28],'如果对方只回答了“是”，下一句怎么问才有用？'],
    ['negotiate','协商与辩论','协商|谈判|争辩|辩论|劝说|解决冲突','conversation-negotiate',[3,27,4],'先把对方的顾虑说准确，你还会坚持原来的方案吗？'],
    ['language','外语表达与语法','英语|法语|西班牙语|德语|日语|韩语|外语|口语|语法|时态|english conversation','conversation-service',[28,3,24],'从对方刚说的那句话里，你能找到哪条回应线索？'],
  ]],
  ['history','历史与考古',[
    ['sources','史料与出处','史料|互证|史实|证词|历史结论|档案|史学|同源|相互印证','evidence-sources',[25,23,9],'两份材料说法相同，会不会只是抄自同一份记录？'],
    ['relic','遗址与器物','考古|文物|遗址|出土|青铜器|陶器','evidence-sources',[23,25,32],'如果只看器物、不看出土位置，会漏掉什么？'],
    ['trade','文明与交流','丝绸之路|丝路|新航路|大航海|文明交流|海上贸易','evidence-sources',[25,28,23],'商人和当地居民记下的同一次相遇，会有什么差别？'],
    ['timeline','时间与变迁','历史|朝代|年代|古代|工业革命|文艺复兴|近代史|世界史','evidence-sources',[25,23,24],'前后发生的两件事，怎样判断它们有没有联系？'],
    ['heritage','文化遗产','文化遗产|非遗|传统文化|民俗|博物馆','evidence-critique',[24,23,30],'哪些细节来自原有传统，哪些可能是后来加上的？'],
  ]],
  ['art','视觉艺术与设计',[
    ['poster','海报与版式','海报|招贴|版式|排版|信息层级|poster','creation-poster',[30,24,4],'路过的人只看三秒，最先该看到什么？'],
    ['colour','色彩与对比','色彩|配色|色相|明度|冷暖色|色轮|颜色搭配','creation-revision',[30,24,10],'只换背景颜色，原来的主角还显眼吗？'],
    ['photo','摄影与构图','摄影|构图|景别|透视法|镜头语言|消失点','creation-revision',[30,26,24],'如果把主体移到画面边上，视线会往哪里走？'],
    ['painting','绘画与赏析','美术|绘画|画作|油画|水墨画|书法|素描|艺术鉴赏','evidence-critique',[24,30,23],'哪一道线条或哪片颜色最能说明你的感受？'],
    ['film','影像与剪辑','剪辑|蒙太奇|分镜|动画制作|影视|短视频','procedure-workflow',[30,3,24],'把两个镜头的顺序交换，观众会怎样理解？'],
  ]],
  ['music','音乐与表演',[
    ['rhythm','节拍与节奏','节拍|节奏|拍号|强弱拍|切分音|节奏型|rhythm','procedure-motion',[3,10,30],'同样多的音，重音换一个位置，听起来还一样吗？'],
    ['pitch','音高与旋律','音阶|音程|旋律|五线谱|简谱|音高','procedure-motion',[3,10,24],'起点不同的两段旋律，怎样比较它们的起伏？'],
    ['listen','听辨与风格','音乐欣赏|乐曲|交响曲|音乐鉴赏|音色|音乐风格','evidence-critique',[3,24,9],'判断风格时，哪一处变化比作品名字更有说服力？'],
    ['performance','演奏与舞台','指法|演奏|弹奏|钢琴|小提琴|古筝|二胡|吉他|竖笛|舞蹈|戏剧|合唱|舞台表演','procedure-motion',[3,24,30],'从准备到收尾，怎样让每个动作都跟得上拍子？'],
    ['compose','编曲与创作','作曲|编曲|音乐创作|和声|配乐|音乐','creation-revision',[3,30,24],'只改一处节奏，你想保留原来的哪一种感受？'],
  ]],
  ['engineering','工程与结构',[
    ['gears','齿轮与传动','齿轮|传动比|机械传动|转速比','procedure-craft',[14,10,15],'多插入一个齿轮，最后一个的转向会变吗？'],
    ['bridge','桥梁与承重','桥梁|桁架|承重|结构稳定|拱桥|受力分析','project-tradeoff',[13,10,30],'相同材料搭两座桥，你会把支撑放在哪里？'],
    ['robot','机器人与控制','机器人|传感器|自动控制|反馈控制|机械臂','debugging-trace',[15,10,9],'指令没有改，为什么机器人会在这一步偏离？'],
    ['circuit','装配与维修','装配|机械故障|维修|返工|组装|零件|机械原理','procedure-repair',[13,30,10],'最后一次正常工作的状态是什么样？'],
    ['design','原型与迭代','原型|产品设计|工程设计|工程项目|工程优化','project-pilot',[30,13,4],'怎样用最少的材料先检验最容易失败的环节？'],
  ]],
  ['craft','劳动与制作',[
    ['paper','折纸与裁切','折纸|书签|折叠|剪纸|纸艺','procedure-craft',[30,22,24],'下一次折叠前，哪两条边应该先对齐？'],
    ['textile','编织与纹样','编织|针织|纹样|刺绣|织物','procedure-craft',[30,24,13],'这段纹样最小的重复单位在哪里？'],
    ['tool','工序与工具','工序|工具使用|手工|制作流程|工艺|加工步骤','procedure-workflow',[13,30,29],'上一道工序留下什么结果，才可以继续？'],
    ['garden','园艺与养护','园艺|种植|养护|园林设计|灌溉','procedure-workflow',[17,12,16],'判断养护方式之前，你想先核对哪一项环境记录？'],
    ['storage','盘点与收纳','收纳|盘点|物料分类|仓储|库存管理','procedure-workflow',[29,27,4],'账面数量和实际记录不一致，先查哪一次出入库？'],
  ]],
  ['economics','经济与资源',[
    ['budget','预算与成本','预算|成本|工时|经费|资源分配|资源调度','project-budget',[27,29,4],'预算再少一成，你最想保住哪一项？'],
    ['market','市场与供需','供需|供给|需求曲线|市场经济|价格弹性|定价','reasoning-modeling',[27,22,29],'想比较两次价格，哪一个条件不能同时变化？'],
    ['decision','机会成本与选择','机会成本|边际效用|沉没成本|经济学|边际收益','project-tradeoff',[27,29,4],'做了这个选择，最有价值的放弃项是什么？'],
    ['interest','利率与复利','单利|复利|利率|现值|时间价值','reasoning-verify',[27,22,9],'每轮都按同一个基数算，结果会怎样变化？'],
    ['logistics','物流与贸易','物流|运输成本|供应链|国际贸易|贸易路线','project-tradeoff',[28,29,27],'路线最短的安排一定能最早到达吗？'],
  ]],
  ['society','社会与公共议题',[
    ['queue','排队与调度','排队|排班|调度|拥堵|客流','project-budget',[29,4,27],'把一个窗口调到另一边，两边的等待会怎样变？'],
    ['campus','校园改进','校园项目|校园环保|读书节|社团|班级活动|食堂','project-proposal',[4,27,18],'谁会最先感受到变化，你怎么知道他的需求？'],
    ['pilot','试点与评估','试点|试行|成效评估|效果评估|方案评估','project-pilot',[4,9,18],'试行前先留下哪一项记录，之后才好比较？'],
    ['public','公民与社区','社区|公共服务|公共资源|公民|公共议题|公共政策','project-tradeoff',[2,28,25],'同一条规则，对不同的人会有什么不同影响？'],
    ['culture','多元与沟通','多元文化|跨文化|沟通技巧|团队合作|同伴沟通','conversation-negotiate',[3,28,24],'同样一句话，对方有没有可能理解成另一层意思？'],
  ]],
  ['sport','运动与协作',[
    ['ball','球类配合','篮球|足球|排球|羽毛球|乒乓球|传球','procedure-motion',[3,18,10],'从接球到传出，哪一步需要先看同伴的位置？'],
    ['track','田径与配速','短跑|长跑|接力跑|配速|田径','reasoning-modeling',[15,22,18],'两段路程不同，直接平均两次速度合适吗？'],
    ['sequence','动作与衔接','动作要领|体操|体育|身体协调|动作节奏','procedure-motion',[3,18,15],'把连续动作拆开，最容易漏掉的是哪一步？'],
    ['rules','规则与裁判','比赛规则|越位|犯规|裁判|赛制','evidence-argument',[3,4,9],'判断这个回合，先核对发生时刻还是最终结果？'],
    ['team','策略与赛程','战术|团队协作|循环赛|淘汰赛|赛程','project-tradeoff',[4,3,29],'如果少一名队员，哪项分工需要最先调整？'],
  ]],
  ['inquiry','综合探究与学习方法',[
    ['control','对照与变量','控制变量|公平实验|对照实验|实验设计','experiment-conditions',[8,12,10],'如果结果不同，怎样确认是哪一个条件造成的？'],
    ['error','读数与误差','测量误差|精度|读数|估读|误差来源','experiment-measurement',[8,10,21],'两次记录不同，可能和读数方法有什么关系？'],
    ['research','调查与提问','研究问题|调查设计|调查报告|研究性学习|探究性学习','evidence-argument',[9,18,25],'这个问题能用什么记录来回答？'],
    ['transfer','迁移与类比','知识迁移|举一反三|类比推理|跨情境|迁移应用','explanation-transfer',[35,9,22],'换个场景，原来的方法还能用在哪一步？'],
    ['reflect','反思与复盘','错题|学习方法|复盘|学习反思|复习策略|思维导图','explanation-teachback',[35,9,4],'再来一次，你会在哪个地方停下来核对？'],
  ]],
];

export const disciplines=catalog.map(([key,name,rows])=>({key,name,topics:rows.map(
  ([slug,title,pattern,path,sites,question])=>({
    id:key+'-'+slug,discipline:name,title,path,sites,question,
    patterns:[title,...pattern.split('|')].map(token=>new RegExp(token,'iu')),
  })
)}));
const topics=disciplines.flatMap(d=>d.topics);
export function specialtyById(id) {
  const found=topics.find(t=>t.id===id);
  if (!found) return null;
  const {patterns,...profile}=found;
  return {...profile,sites:[...profile.sites]};
}

export function identifySpecialty(title, material=[], override) {
  if (override) {
    const chosen=specialtyById(override);
    if (!chosen) throw Error('无法识别学科专题');
    return {...chosen,basis:'teacher'};
  }
  // Never let repeated general keywords from notes outweigh the question.
  for (const [basis,source] of [['topic',title],['material',material.slice(0,6).join('。')]]) {
    const t=String(source||'').normalize('NFKC').replace(/\s+/g,' ')
      .replace(/(?:不要|无需|不必|不需要|禁止|不要求)[^，。；,]+/g,'');
    if (!t) continue;
    let best=null, high=0;
    for (const row of topics) {
      let score=0;
      for (const re of row.patterns) {
        const m=re.exec(t);
        if (!m) continue;
        // A domain-specific match beats a generic task or a bare subject label.
        const tie=(t===row.title?20:0) + (/^(inquiry-|code-test|speech-language|language-argument|society-campus)/.test(row.id)?-2:0)
          + (row.id==='speech-interview' && m[0]==='追问' ? -1 : 0)
          + (['number-graph','number-arithmetic'].includes(row.id)?-0.5:0);
        score=Math.max(score,Math.min(10,m[0].length)+tie+(m.index+m[0].length)/10000);
      }
      if (score>high) {best=row;high=score;}
    }
    if (best) return {...specialtyById(best.id),basis};
  }
  return null;
}
