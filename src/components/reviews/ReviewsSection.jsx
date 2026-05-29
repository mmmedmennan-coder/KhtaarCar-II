import React, { useState } from 'react';
import { StarRating, Button, Textarea, Avatar, Badge, Modal } from '../shared';

const MOCK_REVIEWS = [
  { id: 1, author: 'Yassine Benali', initials: 'YB', rating: 5, date: 'May 2025', text: 'Service impeccable, voiture en parfait état. Livraison à l\'heure et propriétaire très professionnel.', reply: null, helpful: 12, verified: true },
  { id: 2, author: 'Amal Khoury', initials: 'AK', rating: 5, date: 'Apr 2025', text: 'Je recommande vivement cette agence. Très réactif et voiture conforme aux photos.', reply: 'Merci beaucoup Amal, c\'est un plaisir !', helpful: 8, verified: true },
  { id: 3, author: 'Hassan Tazi', initials: 'HT', rating: 4, date: 'Mar 2025', text: 'Bonne expérience globale. Quelques minutes de retard à la livraison mais problème réglé rapidement.', reply: null, helpful: 3, verified: false },
  { id: 4, author: 'Sara Alami', initials: 'SA', rating: 3, date: 'Feb 2025', text: 'Voiture correcte mais intérieur aurait pu être plus propre à la remise. Prix justifié pour le service.', reply: null, helpful: 1, verified: true },
];

const RatingBar = ({ star, count, total }) => (
  <div className="flex items-center gap-2 text-xs">
    <span className="text-gray-500 w-3">{star}</span>
    <span className="text-amber-400">★</span>
    <div className="flex-1 bg-gray-100 rounded-full h-1.5 overflow-hidden">
      <div className="h-full bg-amber-400 rounded-full" style={{ width: total ? `${(count / total) * 100}%` : '0%' }} />
    </div>
    <span className="text-gray-400 w-4 text-right">{count}</span>
  </div>
);

export function ReviewsSummary({ ratings = [45, 32, 12, 5, 2], avgRating = 4.8, totalCount = 96 }) {
  const stars = [5, 4, 3, 2, 1];
  return (
    <div className="flex gap-6 p-4 bg-amber-50 rounded-xl mb-6">
      <div className="flex flex-col items-center justify-center min-w-[80px]">
        <div className="text-4xl font-bold text-[#854F0B]">{avgRating}</div>
        <StarRating value={Math.round(avgRating)} size="sm" />
        <div className="text-xs text-gray-500 mt-1">{totalCount} reviews</div>
      </div>
      <div className="flex-1 flex flex-col gap-1.5">
        {stars.map((s, i) => <RatingBar key={s} star={s} count={ratings[i]} total={totalCount} />)}
      </div>
    </div>
  );
}

export function ReviewCard({ review, canReply = false, onReply, onReport }) {
  const [showReplyBox, setShowReplyBox] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [helpful, setHelpful] = useState(review.helpful);
  const [voted, setVoted] = useState(false);

  return (
    <div className="py-4 border-b border-gray-100 last:border-0">
      <div className="flex items-start gap-3 mb-3">
        <Avatar initials={review.initials} size="md" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-sm">{review.author}</span>
            {review.verified && <Badge variant="success">✓ Verified renter</Badge>}
            <span className="text-xs text-gray-400 ml-auto">{review.date}</span>
          </div>
          <StarRating value={review.rating} size="sm" />
        </div>
      </div>

      <p className="text-sm text-gray-700 leading-relaxed mb-3">{review.text}</p>

      {/* Agency reply */}
      {review.reply && (
        <div className="ml-4 pl-3 border-l-2 border-amber-300 bg-amber-50 rounded-r-lg p-3 mb-3">
          <div className="text-xs font-semibold text-[#854F0B] mb-1">🏢 Agency reply</div>
          <p className="text-sm text-gray-600">{review.reply}</p>
        </div>
      )}

      <div className="flex items-center gap-3 text-xs text-gray-400">
        <button onClick={() => { if (!voted) { setHelpful(h => h + 1); setVoted(true); } }} className={`hover:text-amber-600 transition-colors ${voted ? 'text-amber-600' : ''}`}>
          👍 Helpful ({helpful})
        </button>
        {canReply && !review.reply && (
          <button onClick={() => setShowReplyBox(!showReplyBox)} className="hover:text-amber-600 transition-colors">💬 Reply</button>
        )}
        <button onClick={() => onReport?.(review.id)} className="hover:text-red-500 transition-colors ml-auto">🚩 Report</button>
      </div>

      {showReplyBox && (
        <div className="mt-3">
          <Textarea placeholder="Write your reply..." rows={2} value={replyText} onChange={e => setReplyText(e.target.value)} />
          <div className="flex gap-2 mt-2">
            <Button variant="primary" size="sm" onClick={() => { onReply?.(review.id, replyText); setShowReplyBox(false); }}>Send Reply</Button>
            <Button variant="default" size="sm" onClick={() => setShowReplyBox(false)}>Cancel</Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function WriteReview({ onSubmit, targetName }) {
  const [rating, setRating] = useState(0);
  const [text, setText] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = () => {
    if (rating === 0) return;
    onSubmit?.({ rating, text });
    setSubmitted(true);
  };

  if (submitted) return (
    <div className="text-center py-8">
      <div className="text-4xl mb-3">🎉</div>
      <div className="font-semibold text-lg mb-1">Review submitted!</div>
      <p className="text-sm text-gray-500">Thank you for helping the KhtaarCar community.</p>
    </div>
  );

  return (
    <div className="bg-amber-50 rounded-xl p-5 border border-amber-100">
      <h3 className="font-semibold text-base mb-1">Leave a review</h3>
      {targetName && <p className="text-sm text-gray-500 mb-4">for <strong>{targetName}</strong></p>}
      <div className="mb-4">
        <div className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">Your rating <span className="text-amber-600">*</span></div>
        <StarRating value={rating} onChange={setRating} />
        {rating > 0 && <div className="text-xs text-[#854F0B] mt-1">{['','Poor','Fair','Good','Very good','Excellent'][rating]}</div>}
      </div>
      <Textarea label="Your review" placeholder="Share your experience with this agency or vehicle..." rows={3} value={text} onChange={e => setText(e.target.value)} />
      <Button variant="primary" onClick={handleSubmit} disabled={rating === 0} fullWidth>Submit Review</Button>
    </div>
  );
}

export default function ReviewsSection({ targetId, targetType = 'agency', canReply = false, canReview = true }) {
  const [filter, setFilter] = useState('all');
  const [showWriteModal, setShowWriteModal] = useState(false);
  const filters = ['all', '5★', '4★', '3★', '2★', '1★'];

  const filtered = filter === 'all' ? MOCK_REVIEWS : MOCK_REVIEWS.filter(r => r.rating === parseInt(filter));

  return (
    <div>
      <ReviewsSummary />

      <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
        <div className="flex gap-2 flex-wrap">
          {filters.map(f => (
            <button key={f} onClick={() => setFilter(f)} className={`px-3 py-1 rounded-full text-xs font-medium border transition-all ${filter === f ? 'bg-[#BA7517] text-amber-50 border-[#BA7517]' : 'border-gray-300 text-gray-600 hover:border-amber-400'}`}>{f}</button>
          ))}
        </div>
        {canReview && <Button variant="primary" size="sm" onClick={() => setShowWriteModal(true)}>✍️ Write a review</Button>}
      </div>

      <div>{filtered.map(r => <ReviewCard key={r.id} review={r} canReply={canReply} />)}</div>

      <Modal open={showWriteModal} onClose={() => setShowWriteModal(false)} title="Write a Review">
        <WriteReview onSubmit={() => setShowWriteModal(false)} />
      </Modal>
    </div>
  );
}
