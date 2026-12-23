import AuthLayout, { BrandPanel, AuthHeading } from './AuthLayout';

/** Public account pages (forgot / reset password): the shared split layout with a heading. */
const AuthShell = ({ icon, title, subtitle, children }) => (
  <AuthLayout
    topLink={{ prompt: 'Remembered it?', label: 'Back to sign in', to: '/login' }}
    panel={(
      <BrandPanel
        eyebrow="Account recovery"
        title="Back in your workspace"
        accent="in a minute."
        subtitle="Reset links are single-use and expire after 30 minutes. Your stock, orders and history stay exactly as you left them."
      />
    )}
  >
    <AuthHeading icon={icon} title={title} subtitle={subtitle} />
    {children}
  </AuthLayout>
);

export default AuthShell;
