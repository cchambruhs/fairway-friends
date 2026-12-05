export const metadata = { title: 'Privacy — Fairway Friends' };
export default function Privacy() {
  return (
    <main className="panel" style={{ maxWidth: 720, margin: '40px auto', padding: 32, lineHeight: 1.7, fontSize: 13 }}>
      <p className="eyebrow">FAIRWAY FRIENDS</p>
      <h1>Privacy policy</h1>
      <p><em>Last updated December 5, 2026</em></p>
      <h2>What we collect</h2>
      <p>Your email address and, if you sign in with Google, your name. Disc golf data you or your group add: UDisc scorecards, scores, profile details, gear, photos, league and Clubhouse activity.</p>
      <h2>How we use it</h2>
      <p>Only to run Fairway Friends: signing you in, showing scores, stats, leagues and Clubhouses to the people you play with. We do not sell your data or use it for advertising.</p>
      <h2>Sign-in</h2>
      <p>We store a hashed sign-in session in a cookie. With Google sign-in we receive only your email, name and whether the email is verified. We never see your Google password.</p>
      <h2>Where it is stored</h2>
      <p>On Cloudflare (database and photo storage) in the United States. Sign-in emails are sent through Cloudflare Email Service.</p>
      <h2>Your choices</h2>
      <p>Ask us to export or delete your account and data at any time by contacting the league owner or the site owner listed below.</p>
      <h2>Contact</h2>
      <p>Caleb Chambers, Fairway Friends — fairwayleagueplay.com</p>
    </main>
  );
}
