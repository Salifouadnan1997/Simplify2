my $file = 'src/components/FlipbookPanel.tsx';
open my $in, '<', $file or die $!;
my @lines = <$in>;
close $in;

for my $i (0 .. $#lines) {
    if ($lines[$i] =~ /const handleFileUpload = async/) {
        $lines[$i+2] .= "      setHasLocalUpload(true);\n";
        last;
    }
}

open my $out, '>', $file or die $!;
print $out @lines;
close $out;
