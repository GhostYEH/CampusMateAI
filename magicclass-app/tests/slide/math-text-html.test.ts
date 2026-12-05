import { describe, expect, it } from 'vitest';
import { renderMathTextHtml } from '@/lib/slide/math-text-html';

describe('renderMathTextHtml', () => {
  it('turns Unicode subscripts and superscripts into real tags in prose', () => {
    const html =
      "<p style='font-size:20px;'>函数在区间 [x₀, x₀+h] 上的平均变化率</p>" +
      "<p style='font-size:28px;'>Δy / Δx = [ f(x₀+h) − f(x₀) ] / h</p>";

    const rendered = renderMathTextHtml(html);

    expect(rendered).toContain('x<sub>0</sub>');
    expect(rendered).not.toContain('₀');
    expect(rendered).not.toContain('²');
  });

  it('renders a formula-only paragraph through KaTeX', () => {
    const html =
      "<p style='font-size:17px;'>f '(1) = lim_{h→0} [f(1+h) - f(1)] / h = lim_{h→0} [(1+h)² - 1] / h</p>";

    const rendered = renderMathTextHtml(html);

    expect(rendered).toContain('class="katex"');
    expect(rendered).toContain('class="mop"');
    expect(rendered).not.toContain('_{h→0}');
    expect(rendered).not.toContain('f \'(1)');
  });

  it('keeps authored sub/sup markup instead of flattening it', () => {
    const html =
      "<p style='font-size:22px;'><strong>f'(x<sub>0</sub>) = lim<sub>h→0</sub> (f(x<sub>0</sub>+h) - f(x<sub>0</sub>)) / h</strong></p>";

    const rendered = renderMathTextHtml(html);

    expect(rendered).toBe(html);
  });

  it('upgrades a raw limit inside mixed Chinese prose', () => {
    const html = "<p>当 lim_{h→0} 时，平均变化率趋近于 <strong>2</strong>。</p>";
    const rendered = renderMathTextHtml(html);

    expect(rendered).toContain('<sub>h→0</sub>');
    expect(rendered).not.toContain('_{h→0}');
    expect(rendered).toContain('<strong>2</strong>');
  });
});
