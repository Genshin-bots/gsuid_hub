import { GlassLayer, type GlassLayerProps } from './glass-layer';

/** 懒加载入口：给液态玻璃主题下的主色/危险按钮挂载原版 WebGL2 染色玻璃与弹簧物理层 */
export function LiquidButtonGlass(props: GlassLayerProps) {
  return <GlassLayer {...props} />;
}

export default LiquidButtonGlass;
