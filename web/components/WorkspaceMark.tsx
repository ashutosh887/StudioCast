import Image from "next/image";

export default function WorkspaceMark({ size = 24 }: { size?: number }) {
  return (
    <Image
      src="/logo.png"
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      priority
      className="shrink-0 rounded-full"
      style={{ width: size, height: size }}
    />
  );
}
