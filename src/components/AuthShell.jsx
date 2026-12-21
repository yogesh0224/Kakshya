import { AccountLayout } from './VerificationLayout'

export default function AuthShell({ backTo = '/', backLabel = 'Back to home', ...props }) {
  return <AccountLayout {...props} backTo={backTo} backLabel={backLabel} />
}
