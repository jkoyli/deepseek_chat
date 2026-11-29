import { useTranslate } from '../../i18n/index.js'
import { Button } from '../base/Button.js'
import { openSelectText } from './selectTextState.js'

/** 打开「选择文字」弹窗：把选择范围限制在这一条消息内，方便复制超过一屏的长片段 */
export const SelectTextButton = ({ text }: { text: string }) => {
  const t = useTranslate()
  return (
    <Button size="s" variant="outlined" onClick={() => openSelectText(text)}>
      {t('selectText')}
    </Button>
  )
}
