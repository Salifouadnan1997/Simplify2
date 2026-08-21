my $file = 'src/components/FlipbookPanel.tsx';
open my $in, '<', $file or die $!;
my @lines = <$in>;
close $in;

for my $i (0 .. $#lines) {
    if ($lines[$i] =~ /const loadFlipbookData = async/) {
        # Insert before this line
        $lines[$i-1] .= "    if (hasLocalUpload) return;\n";
        last;
    }
}

open my $out, '>', $file or die $!;
print $out @lines;
close $out;
