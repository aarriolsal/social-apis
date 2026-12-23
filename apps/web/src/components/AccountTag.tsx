// Under a search's title: that it is made with the connected account, and which one.
export const AccountTag = ({ username }: { username: string }) => (
  <p className="account-tag">
    <span className="account-badge ok">Conectado</span>
    {username && <span className="muted">@{username}</span>}
  </p>
)
