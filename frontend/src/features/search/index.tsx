export default function CommandPalette({ onClose }: { onClose: () => void }) {
  return <div className="modal-backdrop" onClick={onClose} />
}
