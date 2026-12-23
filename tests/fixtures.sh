set -e
r="${1:-fixtures}"
mkdir -p "$r/mixed/sub" "$r/long"
ffmpeg -y -v error -f lavfi -i color=red:s=320x180 -frames:v 1 "$r/mixed/02.png"
ffmpeg -y -v error -f lavfi -i color=blue:s=320x180 -frames:v 1 "$r/mixed/sub/12.jpg"
ffmpeg -y -v error -f lavfi -i sine=frequency=450:duration=1.2:sample_rate=24000 "$r/mixed/02.wav"
ffmpeg -y -v error -f lavfi -i color=green:s=320x180:r=25:d=1.8 -f lavfi -i sine=frequency=440:duration=1.8 -c:v libx264 -pix_fmt yuv420p -c:a aac "$r/mixed/10.mp4"
ffmpeg -y -v error -f lavfi -i sine=frequency=570:duration=1.3 "$r/mixed/11.mp3"
echo skip > "$r/mixed/aaa.txt"
ffmpeg -y -v error -f lavfi -i color=red:s=160x90:r=2:d=240 -f lavfi -i color=blue:s=160x90:r=2:d=370 -f lavfi -i color=green:s=160x90:r=2:d=590 -filter_complex '[0:v][1:v][2:v]concat=n=3:v=1:a=0[v]' -map '[v]' -c:v libx264 -preset ultrafast -g 12 -pix_fmt yuv420p "$r/long/twenty.mp4"
ffmpeg -y -v error -f lavfi -i sine=frequency=470:sample_rate=8000:duration=1210 -af "volume=enable='between(t,235,240)+between(t,600,610)':volume=0" "$r/long/long.wav"
du -ah "$r" | tail -15
