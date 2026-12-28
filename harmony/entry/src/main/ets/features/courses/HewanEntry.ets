import { common } from '@kit.AbilityKit';
import { GeneratedApiEnv } from '../../core/GeneratedApiEnv';
import { CampusPalette, darkPalette, lightPalette } from '../../ui/Theme';
import { hewanLink } from './HewanLink';

@Component
export struct HewanEntry {
  @Prop courseId: string = '';
  @Prop darkMode: boolean = false;
  @State error: string = '';

  palette(): CampusPalette { return this.darkMode ? darkPalette : lightPalette; }

  async launch(): Promise<void> {
    const address: string = hewanLink(GeneratedApiEnv.HEWAN_WEB_ORIGIN, GeneratedApiEnv.DEV_HOST,
      GeneratedApiEnv.PROD_API_BASE_URL.length > 0, this.courseId);
    if (!address) {
      this.error = '请联系管理员配置河湾学苑主站地址';
      return;
    }
    try {
      this.error = '';
      const context: common.UIAbilityContext = this.getUIContext().getHostContext() as common.UIAbilityContext;
      await context.openLink(address);
    } catch {
      this.error = '无法打开浏览器，请检查设备设置后重试';
    }
  }

  build() {
    Row({ space: 10 }) {
      Column({ space: 4 }) {
        Text('河湾学苑').fontSize(16).fontWeight(FontWeight.Bold).fontColor(this.palette().text)
        Text(this.error || '在浏览器中打开，首次使用请登录校园账号')
          .fontSize(12).fontColor(this.palette().muted)
      }.alignItems(HorizontalAlign.Start).layoutWeight(1)
      Button('进入课堂').fontSize(14).backgroundColor(this.palette().primary)
        .onClick(() => { this.launch(); })
    }.width('100%').padding(14).borderRadius(16).backgroundColor(this.palette().surface)
  }
}
