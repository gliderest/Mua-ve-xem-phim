import { messageError } from '@/lib/contract'
import { useEffect, useState } from 'react'
import { useAuth } from '@/context/AuthContext'
import { movieService } from '@/services/api'
import { RatingStars } from '@/components/common/RatingStars'
import { IconCheck } from '@/components/svg/Icons'

export function CommentSection({ movieId }: { movieId: string }) {
  const { user } = useAuth()
  if (movieId.startsWith('tmdb-')) {
    return <div className="state-empty">Phim chưa có trong hệ thống để nhận bình luận.</div>
  }
  return <MovieComments key={movieId + ':' + user?.id} movieId={movieId} />
}

function MovieComments({ movieId }: { movieId: string }) {
  const [comments, setComments] = useState<Awaited<ReturnType<typeof movieService.comments>>>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [content, setContent] = useState('')
  const [submitted, setSubmitted] = useState(false)

  const [rating, setRating] = useState(5)
  const [sending, setSending] = useState(false)

  useEffect(() => {
    let active = true
    movieService.comments(movieId)
      .then(rows => { if (active) setComments(rows) })
      .catch(e => { if (active) setError(e.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [movieId])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (loading || sending) return
    setSubmitted(false)
    const invalid = messageError(name.trim(), email.trim(), content.trim(), true)
    if (invalid) return setError(invalid)
    setSending(true)
    setError(null)
    try {
      const saved = await movieService.comment(movieId, {
        name: name.trim(), email: email.trim(), content: content.trim(), rating,
      })
      if (saved.movieId !== movieId || !saved.id) throw new Error('Bình luận không khớp với phim.')
      setComments(rows => [saved, ...rows.filter(c => c.id !== saved.id)])
      setSubmitted(true)
      setName('')
      setEmail('')
      setContent('')
      setRating(5)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSending(false)
    }
  }

  return (
    <section className="section">
      <div className="container">
        <div className="section-head">
          <div>
            <span className="eyebrow">Bình luận &amp; đánh giá</span>
            <h2 className="section-title" style={{ marginTop: 'var(--space-3)' }}>
              Khán giả <em>nói gì</em>
            </h2>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 360px', gap: 'var(--space-6)', alignItems: 'start' }}>
          <div className="comment-list">
            {loading ? (
              Array.from({ length: 3 }).map((_, i) => <div key={i} className="skeleton" style={{ height: 100 }} />)
            ) : error && !comments.length ? null : comments.length === 0 ? (
              <div className="state-empty">Chưa có bình luận nào. Hãy là người đầu tiên!</div>
            ) : (
              comments.map((c) => (
                <article className="card comment-item" key={c.id}>
                  <div className="comment-item__head">
                    <span className="comment-item__name">{c.name}</span>
                    <span className="comment-item__date">
                      {new Date(c.createdAt).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                    </span>
                  </div>
                  <RatingStars value={c.rating} />
                  <p className="comment-item__content" style={{ marginTop: 'var(--space-2)' }}>
                    {c.content}
                  </p>
                </article>
              ))
            )}
            {error && <div className="alert alert--error">{error}</div>}
          </div>

          <form className="card comment-form" onSubmit={submit}>
            <h3 style={{ marginBottom: 'var(--space-4)' }}>Để lại nhận xét</h3>
            {submitted && (
              <div className="alert alert--success" style={{ marginBottom: 'var(--space-4)' }}>
                <IconCheck size={20} /> Đã nhận bình luận của bạn.
              </div>
            )}
            <div className="field">
              <label htmlFor="c-name">Tên của bạn *</label>
              <input minLength={2} disabled={sending} id="c-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="VD: Nguyễn Văn A" required />
            </div>
            <div className="field">
              <label htmlFor="c-email">Email *</label>
              <input disabled={sending} id="c-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ban@email.com" required />
            </div>
            <div className="field">
              <label htmlFor="c-content">Nội dung *</label>
              <textarea minLength={4} disabled={sending} id="c-content" value={content} onChange={(e) => setContent(e.target.value)} placeholder="Cảm nhận của bạn về bộ phim..." required />
            </div>
            <RatingStars interactive={!sending} value={rating} onSelect={setRating} />
            <button disabled={loading || sending} type="submit" className="btn btn--gold btn--block">
              Gửi bình luận
            </button>
          </form>
        </div>
      </div>
    </section>
  )
}
