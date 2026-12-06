import { theme as antTheme, type ThemeConfig } from 'antd';

export function componentTheme(light: boolean): ThemeConfig {
  const style = getComputedStyle(document.documentElement);
  const color = (name: string) => style.getPropertyValue('--rp-' + name).trim();
  return {
    algorithm: light ? antTheme.defaultAlgorithm : antTheme.darkAlgorithm,
    token: {
      colorPrimary: color('accent'), colorInfo: color('accent'), colorLink: color('accent'),
      colorSuccess: color('ok'), colorWarning: color('warning'), colorError: color('down'),
      colorText: color('ink'), colorTextSecondary: color('muted'),
      colorBgBase: color('canvas'), colorBgLayout: color('canvas'),
      colorBgContainer: color('surface'), colorBgElevated: color('elevated'),
      colorBorder: color('line'), colorBorderSecondary: color('line'),
      borderRadius: 10, borderRadiusLG: 18, controlHeight: 40, fontSize: 14,
      fontFamily: 'Manrope, "PingFang SC", "Microsoft YaHei", sans-serif',
    },
    components: {
      Button: {
        colorPrimary: color('choice-bg'), colorPrimaryHover: color('choice-bg'), colorPrimaryActive: color('choice-bg'),
        primaryColor: color('choice-ink'), primaryShadow: 'inset 0 0 0 1px ' + color('choice-border'),
        defaultHoverColor: color('ink'), defaultHoverBorderColor: color('muted'),
        defaultActiveColor: color('ink'), defaultActiveBorderColor: color('accent'), defaultShadow: 'none',
      },
      Menu: { itemBg: 'transparent',
        itemSelectedBg: color('choice-bg'), itemSelectedColor: color('choice-ink'),
        horizontalItemSelectedBg: color('choice-bg'), horizontalItemSelectedColor: color('choice-ink'),
      },
      Select: { optionSelectedBg: color('choice-bg'), optionSelectedColor: color('choice-ink'),
        controlItemBgActiveHover: color('choice-bg'),
      },
      Pagination: { itemActiveBg: color('choice-bg'), itemActiveColor: color('choice-ink'),
        itemActiveColorHover: color('choice-ink'), colorPrimary: color('choice-border'),
        colorPrimaryHover: color('choice-border'),
      },
      Table: { headerBg: 'transparent', headerColor: color('muted'), headerSplitColor: 'transparent',
        cellPaddingBlock: 16, cellPaddingInline: 16, rowHoverBg: color('selected') },
      Tag: {
        defaultBg: 'transparent', colorSuccessBg: 'transparent', colorWarningBg: 'transparent',
        colorErrorBg: 'transparent', colorInfoBg: 'transparent',
        colorSuccess: light ? '#176348' : color('ok'),
        colorWarning: light ? '#8a4107' : color('warning'),
        colorError: light ? '#a0373e' : color('down'),
      },
      Tooltip: { colorBgSpotlight: color('elevated'), colorTextLightSolid: color('ink') },
    },
  };
}
