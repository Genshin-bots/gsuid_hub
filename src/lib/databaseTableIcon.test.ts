import { describe, expect, it } from 'vitest';
import {
  ArrowLeftRight,
  BarChart3,
  Briefcase,
  Database,
  KeyRound,
  Layers,
  Link,
  ScrollText,
  Star,
  User,
  Users,
} from 'lucide-react';
import { getDatabaseTableIcon } from './databaseTableIcon';

const icon = (label: string, table_name = 'sometable') =>
  getDatabaseTableIcon({ label, table_name });

describe('getDatabaseTableIcon', () => {
  it('按展示名关键词匹配，不依赖具体表名', () => {
    expect(icon('模拟盘·持仓')).toBe(Briefcase);
    expect(icon('某游戏·交易流水')).toBe(ArrowLeftRight);
    expect(icon('数据分析管理')).toBe(BarChart3);
    expect(icon('群组数据库')).toBe(Users);
    expect(icon('测试游戏用户管理')).toBe(User);
    expect(icon('测试游戏绑定管理')).toBe(Link);
  });

  it('具体语义优先于泛化词', () => {
    expect(icon('模拟盘·群友关注')).toBe(Star);
    expect(icon('测试游戏账号池管理')).toBe(Layers);
    expect(icon('测试游戏发送-群组绑定')).toBe(Link);
  });

  it('展示名无命中时回落到表名，再回落到默认图标', () => {
    expect(icon('测试表', 'gamecookie')).toBe(KeyRound);
    expect(icon('测试表', 'opslog')).toBe(ScrollText);
    expect(icon('测试表', 'userlogin')).toBe(KeyRound);
    expect(icon('测试表', 'qwerty')).toBe(Database);
  });
});
