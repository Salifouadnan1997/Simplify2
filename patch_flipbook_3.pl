my $file = 'src/components/FlipbookPanel.tsx';
open my $in, '<', $file or die $!;
my @lines = <$in>;
close $in;

for my $i (0 .. $#lines) {
    if ($lines[$i] =~ /max-height: 100%;/ && $lines[$i+1] =~ /max-width: 100%;/ && $lines[$i-3] =~ /#book \{/) {
        $lines[$i] .= "      aspect-ratio: 1 / 1.414;\n";
        last;
    }
}

open my $out, '>', $file or die $!;
print $out @lines;
close $out;
