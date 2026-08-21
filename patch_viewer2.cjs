const fs = require('fs');
const file = 'src/components/flipbook/FlipbookViewer.tsx';
let content = fs.readFileSync(file, 'utf8');

const target1 = `  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const audioAdvanceTimeout = useRef<NodeJS.Timeout | null>(null);`;
const repl1 = `  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const isPlayingRef = useRef(false);
  const audioAdvanceTimeout = useRef<NodeJS.Timeout | null>(null);`;

const target2 = `  const stopAudio = () => {
    setIsAudioPlaying(false);`;
const repl2 = `  const stopAudio = () => {
    setIsAudioPlaying(false);
    isPlayingRef.current = false;`;

const target3 = `  const handleToggleAudio = () => {
    if (isAudioPlaying) {
        stopAudio();
    } else {
        setIsAudioPlaying(true);`;
const repl3 = `  const handleToggleAudio = () => {
    if (isAudioPlaying) {
        stopAudio();
    } else {
        setIsAudioPlaying(true);
        isPlayingRef.current = true;`;

const target4 = `                audioAdvanceTimeout.current = setTimeout(() => {
                    if (isAudioPlaying) {
                        speakCurrentPage();
                    }
                }, 1000);`;
const repl4 = `                audioAdvanceTimeout.current = setTimeout(() => {
                    if (isPlayingRef.current) {
                        speakCurrentPage();
                    }
                }, 1000);`;

content = content.replace(target1, repl1).replace(target2, repl2).replace(target3, repl3).replace(target4, repl4);
fs.writeFileSync(file, content);
console.log("Viewer patched again for refs.");
