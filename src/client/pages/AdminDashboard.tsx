import { useEffect, useState } from 'react'
import { api, errorMessage } from '../api'
import { useApp } from '../context'
import { PageLoader } from '../components'

type UserRow = {
  sub: string
  auth_email: string | null
  role: 'student' | 'agent' | 'admin'
  full_name: string
  phone: string
  created_at: number
}

export function AdminDashboard() {
  const { toast } = useApp()
  const [users, setUsers] = useState<UserRow[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')

  async function refresh() {
    setLoading(true)
    try {
      const result = await api<{ users: UserRow[] }>('/api/admin/users')
      setUsers(result.users)
      setError('')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void refresh() }, [])

  async function setRole(user: UserRow, role: 'student' | 'agent') {
    setBusy(user.sub)
    try {
      await api(`/api/admin/users/${encodeURIComponent(user.sub)}`, {
        method: 'PATCH', body: JSON.stringify({ role }),
      })
      toast(`Updated ${user.full_name} to ${role}.`)
      await refresh()
    } catch (err) { toast(errorMessage(err), 'error') }
    finally { setBusy(null) }
  }

  async function removeUser(user: UserRow) {
    if (!window.confirm(`Delete ${user.full_name} and their listings and requests? This cannot be undone.`)) return
    setBusy(user.sub)
    try {
      await api(`/api/admin/users/${encodeURIComponent(user.sub)}`, { method: 'DELETE' })
      toast(`Deleted ${user.full_name}.`)
      await refresh()
    } catch (err) { toast(errorMessage(err), 'error') }
    finally { setBusy(null) }
  }

  return <main className="container page-pad">
    <div className="page-heading"><span className="eyebrow">Administration</span><h1>User management</h1>
      <p>Change student and agent roles or permanently remove an account, its CampusKey data, and its Neon Auth credentials.</p></div>
    {loading ? <PageLoader label="Loading users…" /> : error ? <div className="error-panel" role="alert">{error}</div> :
      <div className="table-wrap"><table className="admin-table"><thead><tr><th>User</th><th>Contact</th><th>Role</th><th>Joined</th><th>Actions</th></tr></thead>
        <tbody>{users.map((user) => <tr key={user.sub}><td><strong>{user.full_name}</strong><small>{user.auth_email || user.sub}</small></td>
          <td>{user.phone || '—'}</td><td><span className={`status-pill ${user.role}`}>{user.role}</span></td>
          <td>{new Date(user.created_at).toLocaleDateString()}</td><td className="admin-actions">
            {user.role !== 'admin' && <><select aria-label={`Role for ${user.full_name}`} value={user.role}
              disabled={busy === user.sub} onChange={(event) => void setRole(user, event.target.value as 'student' | 'agent')}>
              <option value="student">Student</option><option value="agent">Agent</option></select>
              <button className="button button-quiet danger-text" disabled={busy === user.sub} onClick={() => void removeUser(user)}>Delete</button></>}
          </td></tr>)}</tbody></table></div>}
  </main>
}
