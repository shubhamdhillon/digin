import { navigate, useSwipeNav } from '../lib/swipeNav'

/* Back, in a round chip. Wherever it shows, swiping in from the left edge does the same. */
export default function BackButton({ onClick }: { onClick: () => void }) {
  useSwipeNav({ back: onClick })
  return <button className="back-button" onClick={() => navigate('back', onClick)} aria-label="Back" />
}
