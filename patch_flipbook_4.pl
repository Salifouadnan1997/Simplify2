my $file = 'src/components/FlipbookPanel.tsx';
open my $in, '<', $file or die $!;
my $content = join('', <$in>);
close $in;

$content =~ s/#book \{\s*position: relative;\s*width: 100%;\s*height: 100%;\s*max-height: 100%;\s*max-width: 100%;\s*aspect-ratio: 1 \/ 1.414;\s*background: white;/#book \{\n      position: relative;\n      width: 100%;\n      max-width: calc(100vh * 0.707);\n      max-height: 100%;\n      aspect-ratio: 1 \/ 1.414;\n      background: white;/s;

open my $out, '>', $file or die $!;
print $out $content;
close $out;
