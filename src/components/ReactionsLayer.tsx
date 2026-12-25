import type { QuickMessageBroadcastPayload, ReactionBroadcastPayload } from '../../shared/protocol';

export interface FloatingReaction extends ReactionBroadcastPayload {
  leftPercent: number;
}

interface ReactionsLayerProps {
  reactions: FloatingReaction[];
  activeMessage: QuickMessageBroadcastPayload | null;
}

export function ReactionsLayer({ reactions, activeMessage }: ReactionsLayerProps) {
  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
      {/* Floating emoji reactions */}
      {reactions.map((reaction) => (
        <div
          key={reaction.id}
          className="animate-float-reaction absolute bottom-16 flex flex-col items-center"
          style={{ left: `${reaction.leftPercent}%` }}
        >
          <span className="text-4xl drop-shadow-[0_6px_16px_rgba(0,0,0,0.65)]">
            {reaction.emoji}
          </span>
          <span className="mt-1 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-medium text-white/90 backdrop-blur-sm">
            {reaction.senderName}
          </span>
        </div>
      ))}

      {/* Quick message pill */}
      {activeMessage && (
        <div
          key={activeMessage.id}
          className="animate-slide-in-fade absolute left-1/2 top-5 -translate-x-1/2"
        >
          <div className="flex items-center gap-2 rounded-full border border-white/15 bg-[#141421]/85 px-4 py-2 text-sm text-white shadow-xl backdrop-blur-md">
            <span className="font-semibold text-[#EC4899]">{activeMessage.senderName}:</span>
            <span>{activeMessage.text}</span>
          </div>
        </div>
      )}
    </div>
  );
}
