import {
  Activity,
  ArrowLeftRight,
  BarChart3,
  Bell,
  BellRing,
  Brain,
  Briefcase,
  CalendarCheck,
  Camera,
  CloudSun,
  Coins,
  Database,
  FileText,
  HardDrive,
  Heart,
  Image,
  KeyRound,
  Layers,
  Link,
  ListChecks,
  type LucideIcon,
  MessageSquare,
  Mic,
  Newspaper,
  Puzzle,
  Receipt,
  ScrollText,
  Settings,
  ShieldCheck,
  Star,
  Target,
  Ticket,
  TrendingUp,
  Trophy,
  User,
  Users,
  Wallet,
} from 'lucide-react';

interface TableIconRule {
  icon: LucideIcon;
  /** 匹配中文展示名（子串） */
  label: RegExp;
  /** 匹配表名（全小写、常无分隔符，所以别放 log / ck 这类太短会误中的词） */
  name?: RegExp;
}

// 顺序即优先级：越具体越靠前。展示名先整表匹配一轮，再用表名兜一轮。
const RULES: TableIconRule[] = [
  { icon: CloudSun, label: /天气/, name: /weather/ },
  { icon: Heart, label: /老婆|老公|好感|情侣/, name: /wife|husband|love|affection/ },
  { icon: ShieldCheck, label: /隐私|权限|黑名单|白名单/, name: /privacy|permission|blacklist/ },
  { icon: Activity, label: /活跃|流量|在线/, name: /activ|traffic|online/ },
  { icon: Layers, label: /池/, name: /pool/ },
  { icon: Ticket, label: /刮刮乐|抽奖|彩票|兑换码/, name: /lottery|scratch|ticket|redeem/ },
  { icon: Trophy, label: /榜|排名|排行|成就/, name: /rank|leaderboard|achievement/ },
  { icon: BellRing, label: /订阅/, name: /subscri/ },
  { icon: Bell, label: /推送|通知|提醒/, name: /push|notif|remind/ },
  { icon: CalendarCheck, label: /签到|打卡/, name: /sign|checkin/ },
  {
    icon: KeyRound,
    label: /CK|[Cc]ookie|[Tt]oken|登录|凭证|账号|密钥/,
    name: /cookie|token|login|credential|apikey|secret/,
  },
  { icon: Link, label: /绑定|关联/, name: /bind|link/ },
  { icon: Coins, label: /积分|金币|货币|点数/, name: /coin|point|credit|currency/ },
  { icon: Wallet, label: /账户|钱包|余额|资金/, name: /account|wallet|balance|fund/ },
  { icon: Briefcase, label: /持仓|仓位|资产/, name: /position|holding|portfolio|asset/ },
  { icon: ArrowLeftRight, label: /交易|流水|转账|订单/, name: /trade|transaction|transfer|order/ },
  { icon: Receipt, label: /消费|账单|费用|计费/, name: /cost|bill|expense|usage/ },
  {
    icon: TrendingUp,
    label: /净值|行情|股票|基金|K线|走势/i,
    name: /stock|price|quote|market|nav/,
  },
  { icon: Camera, label: /快照/, name: /snapshot/ },
  { icon: Newspaper, label: /事件|新闻|公告|资讯/, name: /event|news|announce/ },
  { icon: Star, label: /关注|自选|收藏|喜欢/, name: /watch|follow|favorite|star/ },
  { icon: Target, label: /目标/, name: /target|goal/ },
  { icon: ListChecks, label: /任务|计划|待办/, name: /task|job|todo|plan/ },
  { icon: BarChart3, label: /统计|分析|报表|指标/, name: /stat|analy|metric|report/ },
  { icon: FileText, label: /摘要|总结|文档|笔记/, name: /summary|digest|doc|note/ },
  { icon: ScrollText, label: /日志|记录|历史|牌谱|档案/, name: /log(?!in)|record|history|archive/ },
  { icon: HardDrive, label: /缓存|存储|备份/, name: /cache|storage|backup/ },
  { icon: Brain, label: /记忆|AI|知识|人格/, name: /memory|knowledge|persona|^ai/ },
  { icon: MessageSquare, label: /消息|聊天|对话|会话/, name: /message|chat|conversation|session/ },
  { icon: Mic, label: /音色|语音|音频/, name: /voice|audio|tts/ },
  { icon: Image, label: /图片|绘图|相册|表情/, name: /image|picture|photo|meme/ },
  { icon: Puzzle, label: /扩展|插件|launcher/i, name: /extension|plugin|launcher/ },
  { icon: Settings, label: /配置|设置/, name: /config|setting|option/ },
  { icon: Users, label: /群|成员|团队|公会/, name: /group|member|team|guild/ },
  { icon: User, label: /用户|玩家|个人|角色/, name: /user|player|profile/ },
];

/** 按表的展示名 / 表名推断图标；新插件里相似命名的表会自动套上同一套图标。 */
export function getDatabaseTableIcon(table: { label: string; table_name: string }): LucideIcon {
  const byLabel = RULES.find((rule) => rule.label.test(table.label));
  if (byLabel) return byLabel.icon;
  const name = table.table_name.toLowerCase();
  return RULES.find((rule) => rule.name?.test(name))?.icon ?? Database;
}
