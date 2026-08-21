my $file = 'src/components/FlipbookPanel.tsx';
open my $in, '<', $file or die $!;
my @lines = <$in>;
close $in;

for my $i (0 .. $#lines) {
    if ($lines[$i] =~ /<\/script>/ && $lines[$i-1] =~ /updatePages\(/) {
        # already there
        last;
    }
    if ($lines[$i] =~ /<\/script>/) {
        $lines[$i-1] .= "    updatePages();\n";
        last;
    }
}

open my $out, '>', $file or die $!;
print $out @lines;
close $out;
