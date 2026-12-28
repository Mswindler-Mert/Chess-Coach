import { t } from '../i18n'

/** License line, linked to the source code: the GPL asks for this wherever the app is shared. */
export function SourceLink() {
  return (
    <a
      href="https://github.com/Mswindler-Mert/Chess-Coach"
      target="_blank"
      rel="noreferrer"
      className="underline underline-offset-2"
    >
      {t('footer.license', { name: t('app.title') })}
    </a>
  )
}
